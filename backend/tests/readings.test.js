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
    expect(fields).toEqual({ date: '2025-06-15', time: '08:00', value: 110, context: 'fasting', notes: 'after a walk', tags: [] });

    const changed = reading({ value: 145, time: '09:15', context: 'after_meal', notes: null });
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
    await add({ date: '2025-06-12', time: '20:00', value: 103 });
    await add({ date: '2025-06-14', value: 104 });

    const all = await agent.get('/api/readings?pageSize=3').expect(200);
    expect(all.body).toMatchObject({ page: 1, total: 4, totalPages: 2 });
    expect(all.body.readings.map((item) => item.value)).toEqual([104, 103, 102]);
    const second = await agent.get('/api/readings?pageSize=3&page=2').expect(200);
    expect(second.body.readings.map((item) => item.value)).toEqual([101]);
    const filtered = await agent.get('/api/readings?from=2025-06-12&to=2025-06-12').expect(200);
    expect(filtered.body.total).toBe(2);
    await agent.get('/api/readings?from=2025-06-12&to=2025-06-01').expect(400);
  });
});

describe('filters and export', () => {
  it("filters by moment and by the patient's own target range", async () => {
    await add({ value: 75, time: '06:00' });
    await add({ value: 120, time: '07:00', context: 'after_meal' });
    await add({ value: 170, time: '08:00', context: 'after_meal' });
    const values = async (query) => (await agent.get(`/api/readings?${query}`).expect(200)).body.readings.map((item) => item.value);
    expect(await values('context=after_meal')).toEqual([170, 120]);
    expect(await values('status=high')).toEqual([]);
    await agent.put('/api/account/preferences').send({ unit: 'mg/dL', targetLow: 80, targetHigh: 160, plan: [] }).expect(200);
    expect(await values('status=high')).toEqual([170]);
    expect(await values('status=low')).toEqual([75]);
    expect(await values('status=inRange&context=after_meal')).toEqual([120]);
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
      `2025-06-15,08:00,180,10.0,In range,Fasting,Was active; Stressed,"'=HYPERLINK(""x""), then lunch"`,
      '',
    ]);
    expect((await agent.get('/api/readings/export?to=2025-06-01')).text).not.toContain('180');
  });
});

describe('validation', () => {
  it.each([
    ['value', 19],
    ['value', 601],
    ['value', 110.5],
    ['value', '110'],
    ['value', undefined],
    ['date', '2025-02-30'],
    ['date', '15/06/2025'],
    ['date', '1999-12-31'],
    ['time', '24:00'],
    ['time', '8:00'],
    ['context', 'brunch'],
    ['notes', 'x'.repeat(501)],
    ['notes', 'a\0b'],
    ['userId', 'someone-else'],
  ])('rejects %s = %j', async (field, value) => {
    const response = await add({ [field]: value }).expect(400);
    expect(response.body.error.fields).toHaveProperty(field);
  });

  it.each([20, 600])('accepts the limit value %i', (value) => add({ value }).expect(201));

  it('rejects an invalid id', async () => {
    await agent.get('/api/readings/123').expect(400);
  });

  it("judges the future by the patient's own clock", async () => {
    // It is 10:00 on 15 June in New York...
    await add({ time: '10:00' }).expect(201);
    expect((await add({ time: '11:00' }).expect(400)).body.error.fields).toHaveProperty('time');
    expect((await add({ date: '2025-06-16', time: '00:00' }).expect(400)).body.error.fields).toHaveProperty('date');
    // ...and already 19:30 in Kolkata.
    const { agent: indian } = await registeredClient(app, { timezone: 'Asia/Kolkata' });
    await add({ time: '19:00' }, indian).expect(201);
  });
});

describe('four readings per day', () => {
  it('refuses the fifth but allows other days and other patients', async () => {
    for (const time of ['06:00', '07:00', '08:00', '09:00']) await add({ time }).expect(201);
    const fifth = await add({ time: '09:30' }).expect(409);
    expect(fifth.body.error.code).toBe('DAILY_LIMIT_REACHED');
    await add({ date: '2025-06-14' }).expect(201);
    const { agent: other } = await registeredClient(app);
    await add({}, other).expect(201);
  });

  it('holds when many requests arrive at once', async () => {
    const responses = await Promise.all(Array.from({ length: 12 }, () => add()));
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(4);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(8);
  });

  it('frees a place after a deletion, whichever reading was deleted', async () => {
    const ids = [];
    for (const time of ['06:00', '07:00', '08:00', '09:00']) ids.push((await add({ time })).body.reading.id);
    await agent.delete(`/api/readings/${ids[1]}`).expect(204);
    await add({ time: '07:30' }).expect(201);
    await add({ time: '07:45' }).expect(409);
  });

  it('applies when a reading moves to a full day, but not to edits within it', async () => {
    const full = [];
    for (const time of ['06:00', '07:00', '08:00', '09:00']) full.push((await add({ time })).body.reading.id);
    const other = (await add({ date: '2025-06-14' })).body.reading.id;
    await agent.put(`/api/readings/${other}`).send(reading()).expect(409);
    await agent.put(`/api/readings/${full[3]}`).send(reading({ value: 99 })).expect(200);
    await agent.put(`/api/readings/${full[3]}`).send(reading({ date: '2025-06-14' })).expect(200);
    await agent.put(`/api/readings/${other}`).send(reading()).expect(200);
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
