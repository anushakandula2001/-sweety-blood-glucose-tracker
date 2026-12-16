import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { describeExperiment } from '../src/services/experiments.js';
import { findHabits } from '../src/services/insights.js';
import { findGap, findLesson } from '../src/services/lessons.js';
import { createTestApp, createTestPool, reading, registeredClient, reset } from './helpers.js';

let pool;
let app;
let agent;
let clock; // New York is 4 hours behind
const at = (time) => {
  clock = new Date(`2025-06-15T${time}:00-04:00`);
};
beforeAll(async () => {
  pool = await createTestPool();
  app = createTestApp(pool, { now: () => clock });
});
beforeEach(async () => {
  at('15:00');
  await reset(pool);
  ({ agent } = await registeredClient(app));
});
afterAll(() => pool?.end());

const add = (overrides, as = agent) => as.post('/api/readings').send(reading(overrides));

describe('lessons', () => {
  const item = (id, date, time, slot, value) => ({ id, date, time, slot, value });

  it('shows what breakfast did', () => {
    const before = item('b', '2025-06-15', '07:00', 'morning', 110);
    expect(findLesson(item('a', '2025-06-15', '09:00', 'after_breakfast', 165), [before])).toEqual({ type: 'meal', change: 55, before: 110, time: '07:00' });
  });

  it('otherwise compares with what is usual at that moment, leaving itself and later readings out', () => {
    const history = [100, 110, 120, 110, 110].map((value, i) => item(`h${i}`, `2025-06-0${i + 1}`, '07:00', 'morning', value));
    const current = item('x', '2025-06-10', '07:00', 'morning', 128);
    const later = item('y', '2025-06-10', '09:00', 'morning', 400);
    expect(findLesson(current, [...history, current, later])).toEqual({ type: 'usual', slot: 'morning', usual: 110, difference: 18, count: 5 });
  });

  it('says how many readings are still needed instead of guessing', async () => {
    expect((await add().expect(201)).body.lesson).toEqual({ type: 'learning', slot: 'morning', needed: 5 });
  });

  it('points to the slot that is checked least, if it is still free today', () => {
    const many = (slot) => Array.from({ length: 4 }, () => ({ slot }));
    const recent = [...many('morning'), ...many('after_dinner'), { slot: 'after_breakfast' }];
    expect(findGap(recent)).toMatchObject({ slot: 'after_lunch', count: 0 });
    expect(findGap(recent, ['after_breakfast', 'after_dinner'])).toMatchObject({ slot: 'after_breakfast', count: 1 });
    expect(findGap(['morning', 'after_lunch', 'after_dinner', 'after_breakfast'].flatMap(many))).toBeNull();
  });
});

describe('habits', () => {
  const list = (count, slot, value, tags) => Array.from({ length: count }, () => ({ slot, value, tags }));

  it('compares only within the same slot, and only with enough readings', () => {
    const readings = [...list(4, 'after_breakfast', 140, ['active']), ...list(6, 'after_breakfast', 175, []), ...list(9, 'morning', 90, ['active'])];
    expect(findHabits(readings)).toEqual([{ slot: 'after_breakfast', tag: 'active', difference: -35, count: 4, others: 6 }]);
    expect(findHabits(readings.slice(1))).toEqual([]);
  });

  it('stores tags without repeats and rejects unknown ones', async () => {
    const saved = await add({ tags: ['stress', 'active', 'stress'] }).expect(201);
    expect(saved.body.reading.tags).toEqual(['active', 'stress']);
    await add({ tags: ['lucky'] }).expect(400);
  });
});

describe('sending a reading twice', () => {
  const clientId = '7d0f1b1e-6f0c-4c59-9c39-0a7c8a7b7f11';

  it('stores it once, even when the day is full or both arrive together', async () => {
    const [first, second] = await Promise.all([add({ clientId }), add({ clientId })]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(first.body.reading.id).toBe(second.body.reading.id);
    for (const slot of ['after_breakfast', 'after_lunch', 'after_dinner']) await add({ slot }).expect(201);
    await add({ clientId }).expect(201);
    await add().expect(409);
  });

  it('keeps patients apart', async () => {
    await add({ clientId, value: 300 }).expect(201);
    const { agent: other } = await registeredClient(app);
    expect((await add({ clientId, value: 100 }, other).expect(201)).body.reading.value).toBe(100);
  });
});

describe('experiments', () => {
  const create = async (body) =>
    (await agent.post('/api/experiments').send({ title: 'What does rice do?', conditionA: 'Rice', ...body }).expect(201)).body.experiment;
  const before = (value, time) => reading({ value, time, slot: 'morning' });
  const after = (value, time) => reading({ value, time, slot: 'after_breakfast' });

  it('runs a try from the first check to the second', async () => {
    const { id } = await create();
    at('12:00');
    const started = await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: before(110, '12:00') }).expect(201);
    expect(started.body).toMatchObject({ started: true, experiment: { trials: [{ state: 'waiting' }] } });
    const trialId = started.body.experiment.trials[0].id;
    expect((await agent.get('/api/experiments/next')).body.next).toMatchObject({ type: 'waiting', trial: { id: trialId }, dueMinutes: 120 });
    await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: before(110, '12:00') }).expect(409);

    const url = `/api/experiments/${id}/trials/${trialId}/after`;
    at('14:00');
    const early = await agent.put(url).send({ reading: after(170, '12:30') }).expect(400);
    expect(early.body.error.fields).toHaveProperty('time');
    const done = await agent.put(url).send({ reading: after(170, '14:00') }).expect(200);
    expect(done.body.experiment).toMatchObject({ a: { count: 1, average: 60 }, remaining: 2, conclusion: null });
    await agent.put(url).send({ reading: after(170, '14:00') }).expect(409);
    // The rejected attempts left nothing behind.
    expect((await agent.get('/api/readings')).body.total).toBe(2);
  });

  it('can use readings that are already saved, once', async () => {
    const { id } = await create();
    const first = (await add({ value: 100, time: '12:30', slot: 'morning' })).body.reading.id;
    const second = (await add({ value: 150, time: '14:30', slot: 'after_breakfast' })).body.reading.id;
    const started = await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', readingId: first }).expect(201);
    const trial = started.body.experiment.trials[0].id;
    const dinner = (await add({ value: 150, time: '14:40', slot: 'after_dinner' })).body.reading.id;
    const url = `/api/experiments/${id}/trials/${trial}/after`;
    await agent.put(url).send({ readingId: first }).expect(404);
    expect((await agent.put(url).send({ readingId: dinner }).expect(400)).body.error.fields.slot).toBe('The second check is your After breakfast reading.');
    await agent.put(url).send({ readingId: second }).expect(200);
    await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', readingId: second }).expect(404);
  });

  it.each([65, 260])('saves a first value of %i but does not start a try with it', async (value) => {
    const { id } = await create();
    const response = await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: before(value, '14:50') }).expect(201);
    expect(response.body).toMatchObject({ started: false, reading: { value }, experiment: { trials: [] } });
    expect((await agent.get('/api/readings')).body.total).toBe(1);
  });

  it('needs the slots before and after one meal', async () => {
    const { id } = await create();
    await add({ slot: 'after_breakfast' }).expect(201);
    const response = await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: before(110, '14:50') }).expect(409);
    expect(response.body.error.code).toBe('NO_ROOM_FOR_TRIAL');
    const late = { ...before(110, '14:50'), slot: 'after_dinner' };
    expect((await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: late }).expect(400)).body.error.fields).toHaveProperty('slot');
    expect((await agent.get('/api/readings')).body.total).toBe(1); // neither attempt left a reading behind
    const lunch = { ...before(110, '14:50'), slot: 'after_lunch' };
    await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: lunch }).expect(201);
  });

  it('keeps the readings when a try is removed, and drops the try with its first reading', async () => {
    const { id } = await create();
    const start = async () =>
      (await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: before(110, '14:50') }).expect(201)).body;
    const one = await start();
    await agent.delete(`/api/experiments/${id}/trials/${one.experiment.trials[0].id}`).expect(204);
    expect((await agent.get('/api/readings')).body.total).toBe(1);
    await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', readingId: one.reading.id }).expect(201);
    await agent.delete(`/api/readings/${one.reading.id}`).expect(204);
    expect((await agent.get('/api/experiments')).body.experiments[0].trials).toEqual([]);
  });

  it('belongs to one patient', async () => {
    const { id } = await create();
    const mine = (await add({ time: '14:30' })).body.reading.id;
    const { agent: stranger } = await registeredClient(app);
    expect((await stranger.get('/api/experiments')).body.experiments).toEqual([]);
    await stranger.patch(`/api/experiments/${id}`).send({ finished: true }).expect(404);
    await stranger.delete(`/api/experiments/${id}`).expect(404);
    await stranger.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: before(110, '14:50') }).expect(404);
    const own = (await stranger.post('/api/experiments').send({ title: 'x', conditionA: 'x' })).body.experiment.id;
    await stranger.post(`/api/experiments/${own}/trials`).send({ condition: 'a', readingId: mine }).expect(404);
  });

  describe('conclusions', () => {
    const now = { date: '2025-06-20', time: '12:00' };
    const trial = (condition, rise, afterTime = '14:00') => ({
      id: `${condition}${rise}`, condition,
      before: { date: '2025-06-10', time: '12:00', value: 100 },
      after: { date: '2025-06-10', time: afterTime, value: 100 + rise },
    });
    const conclusionOf = (trials, conditionB = null) => describeExperiment({ conditionA: 'A', conditionB, tries: 3, trials }, now).conclusion;

    it('needs two complete tries of each', () => {
      expect(conclusionOf([trial('a', 60)])).toBeNull();
      expect(conclusionOf([trial('a', 60), trial('a', 50)])).toEqual({ type: 'rise', average: 55 });
      expect(conclusionOf([trial('a', 60), trial('a', 50), trial('b', 10)], 'B')).toBeNull();
    });

    it('claims a difference only when it is large and the results do not overlap', () => {
      const a = [trial('a', 60), trial('a', 70)];
      expect(conclusionOf([...a, trial('b', 20), trial('b', 30)], 'B')).toEqual({ type: 'comparison', difference: -40, verdict: 'lower' });
      expect(conclusionOf([...a, trial('b', 50), trial('b', 58)], 'B').verdict).toBe('unclear'); // too small
      expect(conclusionOf([...a, trial('b', 5), trial('b', 62)], 'B').verdict).toBe('unclear'); // overlapping
    });

    it('ignores a try whose times were edited out of range', () => {
      expect(conclusionOf([trial('a', 60), trial('a', 50, '18:00')])).toBeNull();
    });
  });
});

describe('medicines', () => {
  it('are ticked per day and kept apart', async () => {
    const { id } = (await agent.post('/api/medications').send({ name: 'Metformin', moment: 'morning' }).expect(201)).body.medication;
    await agent.put(`/api/medications/${id}/ticks/2025-06-15`).send({ taken: true }).expect(204);
    await agent.put(`/api/medications/${id}/ticks/2025-06-15`).send({ taken: true }).expect(204);
    expect((await agent.get('/api/medications')).body.medications).toEqual([{ id, name: 'Metformin', moment: 'morning', taken: true }]);
    await agent.put(`/api/medications/${id}/ticks/2025-06-16`).send({ taken: true }).expect(400);
    const { agent: stranger } = await registeredClient(app);
    await stranger.put(`/api/medications/${id}/ticks/2025-06-15`).send({ taken: false }).expect(404);
    await stranger.delete(`/api/medications/${id}`).expect(404);
    await agent.delete(`/api/medications/${id}`).expect(204);
    expect((await agent.get('/api/medications')).body.medications).toEqual([]);
  });

  it('do not count today as missed before it is over', async () => {
    await agent.post('/api/medications').send({ name: 'Metformin', moment: 'morning' }).expect(201);
    const medicines = async () => (await agent.get('/api/visit?days=14')).body.visit.medications;
    expect(await medicines()).toEqual([]);
    clock = new Date('2025-06-18T14:00:00Z');
    expect(await medicines()).toEqual([{ name: 'Metformin', moment: 'morning', ticked: 0, days: 3 }]);
  });
});

describe('sharing', () => {
  const share = async (body) => (await agent.post('/api/visit/links').send(body).expect(201)).body;
  const doctor = { kind: 'doctor', label: 'Dr Mehta', days: 30, expiresInDays: 7 };
  const open = async (token, status = 200) => {
    const { default: request } = await import('supertest');
    return (await request(app).post('/api/shared').set('X-Requested-With', 'sweety').send({ token }).expect(status)).body.shared;
  };

  it('lets a doctor see the summary without logging in, and leaves notes out unless chosen', async () => {
    await add({ value: 140, notes: 'private thought' }).expect(201);
    await agent.post('/api/visit/questions').send({ text: 'Is my target right?' }).expect(201);
    const { token, link } = await share(doctor);
    const shared = await open(token);
    expect(shared).toMatchObject({ kind: 'doctor', patient: { fullName: 'Asha Rao' }, report: { summary: { count: 1, average: 140 } } });
    expect(shared.questions[0].text).toBe('Is my target right?');
    expect(JSON.stringify(shared)).not.toMatch(/private thought|@example\.com/);
    expect(JSON.stringify(await open((await share({ ...doctor, includeNotes: true })).token))).toMatch('private thought');

    const links = (await agent.get('/api/visit/links')).body.links;
    expect(links.find((item) => item.id === link.id)).toMatchObject({ viewCount: 1 });
    expect(JSON.stringify(links)).not.toContain(token);
  });

  it('keeps a doctor link to its own period', async () => {
    const { token } = await share(doctor);
    clock = new Date('2025-06-17T14:00:00Z');
    await add({ date: '2025-06-17' }).expect(201);
    expect((await open(token)).report).toMatchObject({ to: '2025-06-15', summary: { count: 0 } });
  });

  it('shows family only the last week of readings', async () => {
    await add({ date: '2025-06-01', value: 333 });
    await add({ value: 120, tags: ['unwell'], notes: 'private thought' });
    await agent.post('/api/visit/questions').send({ text: 'Is my target right?' }).expect(201);
    const { token } = await share({ kind: 'family', label: 'My daughter', expiresInDays: 90 });
    const shared = await open(token);
    expect(shared.report.summary).toMatchObject({ count: 1, average: 120 });
    expect(JSON.stringify(shared)).not.toMatch(/private thought|target right|unwell|333/);
  });

  it('stops working when revoked or expired', async () => {
    const one = await share(doctor);
    const { agent: stranger } = await registeredClient(app);
    await stranger.delete(`/api/visit/links/${one.link.id}`).expect(404);
    await agent.delete(`/api/visit/links/${one.link.id}`).expect(204);
    await open(one.token, 404);
    const two = await share(doctor);
    clock = new Date(clock.getTime() + 7 * 86_400_000 + 1000);
    await open(two.token, 404);
    await open('made-up', 404);
  });

  it('gives a link no other access', async () => {
    const { default: request } = await import('supertest');
    const { token } = await share(doctor);
    await request(app).get('/api/readings').set('Cookie', `sweety_session=${token}`).expect(401);
  });
});
