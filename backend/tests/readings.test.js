import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createTestPool, reading, registeredClient, reset } from './helpers.js';

let pool;
let app;
let agent;
beforeAll(async () => {
  pool = await createTestPool();
  app = createTestApp(pool);
});
beforeEach(async () => {
  await reset(pool);
  ({ agent } = await registeredClient(app));
});
afterAll(() => pool?.end());

const add = (overrides, as = agent) => as.post('/api/readings').send(reading(overrides));

describe('managing readings', () => {
  it('creates, reads, updates and deletes a reading', async () => {
    const created = await add({ notes: '  after a walk ' }).expect(201);
    const { id, ...fields } = created.body.reading;
    expect(fields).toEqual({ date: '2025-06-15', time: '08:00', value: 110, slot: 'morning', notes: 'after a walk', tags: [] });

    const changed = reading({ value: 145, time: '09:15', slot: 'after_breakfast', notes: null });
    await agent.put(`/api/readings/${id}`).send(changed).expect(200);
    const fetched = await agent.get(`/api/readings/${id}`).expect(200);
    expect(fetched.body.reading).toEqual({ id, ...changed, tags: [] });

    await agent.delete(`/api/readings/${id}`).expect(204);
    await agent.get(`/api/readings/${id}`).expect(404);
    await agent.delete(`/api/readings/${id}`).expect(404);
  });

  it('lists newest first, with a date filter and pages', async () => {
    await add({ date: '2025-06-10', value: 101 });
    await add({ date: '2025-06-12', time: '07:00', value: 102 });
    await add({ date: '2025-06-12', time: '20:00', slot: 'after_dinner', value: 103 });
    await add({ date: '2025-06-14', value: 104 });

    const all = await agent.get('/api/readings?page=1&limit=3').expect(200);
    expect(all.body).toMatchObject({ page: 1, limit: 3, total: 4, totalPages: 2 });
    expect(all.body.readings.map((item) => item.value)).toEqual([104, 103, 102]);
    const second = await agent.get('/api/readings?page=2&limit=3').expect(200);
    expect(second.body.readings.map((item) => item.value)).toEqual([101]);
    const filtered = await agent.get('/api/readings?from=2025-06-12&to=2025-06-12').expect(200);
    expect(filtered.body.total).toBe(2);
    await agent.get('/api/readings?from=2025-06-12&to=2025-06-01').expect(400);
    expect((await agent.get('/api/readings').expect(200)).body).toMatchObject({ page: 1, limit: 20 });
    for (const query of ['limit=0', 'limit=101', 'page=0', 'limit=ten']) await agent.get(`/api/readings?${query}`).expect(400);
  });
});

describe('filters and export', () => {
  it("filters by slot and by the patient's own target range", async () => {
    await add({ value: 75, time: '06:00' });
    await add({ value: 120, time: '07:00', slot: 'after_breakfast' });
    await add({ value: 170, time: '08:00', slot: 'after_lunch' });
    const values = async (query) => (await agent.get(`/api/readings?${query}`).expect(200)).body.readings.map((item) => item.value);
    expect(await values('slot=after_breakfast')).toEqual([120]);
    expect(await values('status=high')).toEqual([]);
    await agent.put('/api/account/preferences').send({ unit: 'mg/dL', targetLow: 80, targetHigh: 160, plan: [] }).expect(200);
    expect(await values('status=high')).toEqual([170]);
    expect(await values('status=low')).toEqual([75]);
    expect(await values('status=inRange&slot=after_breakfast')).toEqual([120]);
    await agent.get('/api/readings?status=great').expect(400);
  });

  it('exports only own readings, safely quoted, as CSV', async () => {
    await add({ value: 180, tags: ['active', 'stress'], notes: '=HYPERLINK("x"), then lunch' });
    const { agent: stranger } = await registeredClient(app);
    await add({ value: 555 }, stranger);
    const response = await agent.get('/api/readings/export').expect(200);
    expect(response.headers['content-type']).toMatch('text/csv');
    expect(response.headers['content-disposition']).toMatch('sweety-readings.csv');
    expect(response.text.replace('\uFEFF', '').split('\r\n')).toEqual([
      'Date,Time,mg/dL,mmol/L,Status,Taken,What was going on,Notes',
      `2025-06-15,08:00,180,10.0,In range,Morning (fasting),Was active; Stressed,"'=HYPERLINK(""x""), then lunch"`,
      '',
    ]);
    expect((await agent.get('/api/readings/export?to=2025-06-01')).text).not.toContain('180');
  });
});

describe('validation', () => {
  it.each([
    ['value', 39],
    ['value', 601],
    ['value', 110.5],
    ['value', '110'],
    ['value', undefined],
    ['date', '2025-02-30'],
    ['date', '15/06/2025'],
    ['date', '1999-12-31'],
    ['time', '24:00'],
    ['time', '8:00'],
    ['slot', 'brunch'],
    ['slot', undefined],
    ['notes', 'x'.repeat(501)],
    ['notes', 'a\0b'],
    ['userId', 'someone-else'],
  ])('rejects %s = %j', async (field, value) => {
    const response = await add({ [field]: value }).expect(400);
    expect(response.body.error.fields).toHaveProperty(field);
  });

  it.each([40, 600])('accepts the limit value %i', (value) => add({ value }).expect(201));

  it('explains what is wrong with a value or a date', async () => {
    const fieldsFor = async (overrides) => (await add(overrides).expect(400)).body.error.fields;
    for (const value of [undefined, null]) expect(await fieldsFor({ value })).toEqual({ value: 'Please enter a glucose value.' });
    for (const value of [39, 601, 110.5]) expect(await fieldsFor({ value })).toEqual({ value: 'Value must be between 40 and 600 mg/dl.' });
    expect(await fieldsFor({ date: '2025-06-16' })).toEqual({ date: 'Date cannot be in the future.' });
  });

  it('fills in a time when none is given', async () => {
    const timeOf = async (overrides) => (await add({ time: undefined, ...overrides }).expect(201)).body.reading.time;
    expect(await timeOf({ slot: 'after_lunch' })).toBe('10:00'); // now
    expect(await timeOf({ slot: 'after_lunch', date: '2025-06-14' })).toBe('15:00'); // the usual time
    const { id } = (await add({ date: '2025-06-13', time: '22:15' })).body.reading;
    await agent.put(`/api/readings/${id}`).send(reading({ date: '2025-06-13', time: undefined, value: 99 })).expect(200);
    expect((await agent.get(`/api/readings/${id}`)).body.reading).toMatchObject({ time: '22:15', value: 99 });
    await agent.put(`/api/readings/${id}`).send(reading({ time: undefined })).expect(400); // 22:15 today has not come yet
  });

  it('rejects an invalid id', async () => {
    await agent.get('/api/readings/123').expect(400);
  });

  it("judges the future by the patient's own clock", async () => {
    // It is 10:00 on 15 June in New York...
    await add({ time: '10:00' }).expect(201);
    expect((await add({ time: '11:00', slot: 'after_lunch' }).expect(400)).body.error.fields).toHaveProperty('time');
    expect((await add({ date: '2025-06-16', time: '00:00' }).expect(400)).body.error.fields).toHaveProperty('date');
    // ...and already 19:30 in Kolkata.
    const { agent: indian } = await registeredClient(app, { timezone: 'Asia/Kolkata' });
    await add({ time: '19:00' }, indian).expect(201);
  });
});

const SLOTS = ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'];
const fillDay = async (date) => {
  const ids = [];
  for (const slot of SLOTS) ids.push((await add({ date, slot, time: '06:00' }).expect(201)).body.reading.id);
  return ids;
};

describe('one reading per slot, four per day', () => {
  it('refuses a second reading for the same slot and date', async () => {
    await add({ slot: 'after_lunch' }).expect(201);
    const second = await add({ slot: 'after_lunch', time: '09:00' }).expect(409);
    expect(second.body.error).toEqual({
      code: 'SLOT_TAKEN',
      message: 'You already have an After lunch reading for this date.',
      fields: { slot: 'You already have an After lunch reading for this date.' },
    });
    await add({ slot: 'morning' }).expect(201);
    expect((await add({ slot: 'morning' }).expect(409)).body.error.message).toBe('You already have a Morning (fasting) reading for this date.');
    await add({ slot: 'after_lunch', date: '2025-06-14' }).expect(201);
  });

  it('refuses the fifth but allows other days and other patients', async () => {
    await fillDay('2025-06-15');
    const fifth = await add().expect(409);
    expect(fifth.body.error).toMatchObject({ code: 'DAILY_LIMIT_REACHED', message: 'You can add only 4 readings per day.' });
    await add({ date: '2025-06-14' }).expect(201);
    const { agent: other } = await registeredClient(app);
    await add({}, other).expect(201);
  });

  it('holds when many requests arrive at once', async () => {
    const responses = await Promise.all(Array.from({ length: 12 }, (_, index) => add({ slot: SLOTS[index % 4] })));
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(4);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(8);
  });

  it('frees the slot after a deletion', async () => {
    const ids = await fillDay('2025-06-15');
    await agent.delete(`/api/readings/${ids[1]}`).expect(204);
    await add({ slot: 'morning' }).expect(409);
    await add({ slot: 'after_breakfast' }).expect(201);
  });

  it('applies when a reading is edited, but a reading never blocks itself', async () => {
    const full = await fillDay('2025-06-15');
    const other = (await add({ date: '2025-06-14' })).body.reading.id;
    await agent.put(`/api/readings/${other}`).send(reading()).expect(409);
    await agent.put(`/api/readings/${full[3]}`).send(reading({ slot: 'after_dinner', value: 99 })).expect(200);
    const clash = await agent.put(`/api/readings/${full[3]}`).send(reading({ date: '2025-06-14', slot: 'morning' })).expect(409);
    expect(clash.body.error.code).toBe('SLOT_TAKEN');
    await agent.put(`/api/readings/${full[3]}`).send(reading({ date: '2025-06-14', slot: 'after_lunch' })).expect(200);
    await agent.put(`/api/readings/${other}`).send(reading({ slot: 'after_dinner' })).expect(200);
  });
});

describe('data isolation', () => {
  it("hides one patient's readings from another everywhere", async () => {
    const { id } = (await add({ value: 333 })).body.reading;
    const { agent: stranger } = await registeredClient(app);
    await stranger.get(`/api/readings/${id}`).expect(404);
    await stranger.put(`/api/readings/${id}`).send(reading()).expect(404);
    await stranger.delete(`/api/readings/${id}`).expect(404);
    expect((await stranger.get('/api/readings')).body.total).toBe(0);
    for (const type of ['daily', 'month-to-date']) {
      expect((await stranger.get(`/api/reports/${type}`)).body.report.summary.count).toBe(0);
    }
    expect((await agent.get(`/api/readings/${id}`).expect(200)).body.reading.value).toBe(333);
  });
});
