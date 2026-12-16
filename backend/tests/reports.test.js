import request from 'supertest';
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
  for (const [date, time, value, slot = 'morning'] of [
    ['2025-04-30', '23:59', 500], // just outside the previous month
    ['2025-05-01', '00:00', 60],
    ['2025-05-31', '23:59', 200],
    ['2025-06-01', '00:00', 100],
    ['2025-06-14', '09:00', 150],
    ['2025-06-15', '09:00', 190, 'after_breakfast'],
    ['2025-06-15', '07:00', 65],
  ]) {
    await agent.post('/api/readings').send(reading({ date, time, value, slot })).expect(201);
  }
});
afterAll(() => pool?.end());

const report = async (path) => (await agent.get(`/api/reports/${path}`).expect(200)).body.report;

describe('reports', () => {
  it('daily: today by default, in time order', async () => {
    const daily = await report('daily');
    expect(daily).toMatchObject({ from: '2025-06-15', to: '2025-06-15' });
    expect(daily.summary).toEqual({
      count: 2, minimum: 65, maximum: 190, average: 127.5, low: 1, inRange: 0, high: 1, daysWithReadings: 1,
    });
    expect(daily.readings.map((item) => item.time)).toEqual(['07:00', '09:00']);
  });

  it('month-to-date: from the 1st to today, both included', async () => {
    const mtd = await report('month-to-date');
    expect(mtd).toMatchObject({ from: '2025-06-01', to: '2025-06-15' });
    expect(mtd.summary).toMatchObject({ count: 4, minimum: 65, maximum: 190, average: 126.3, daysWithReadings: 3 });
    expect(mtd.days.map((day) => day.date)).toEqual(['2025-06-01', '2025-06-14', '2025-06-15']);
  });

  it('month-to-date: stops at a chosen date', async () => {
    const mtd = await report('month-to-date?date=2025-06-14');
    expect(mtd.summary).toMatchObject({ count: 2, average: 125 });
  });

  it('monthly: the whole previous month and nothing around it', async () => {
    const previous = await report('monthly');
    expect(previous).toMatchObject({ from: '2025-05-01', to: '2025-05-31' });
    expect(previous.summary).toMatchObject({ count: 2, minimum: 60, maximum: 200, average: 130 });
  });

  it('follow a selected date, as in the assignment', async () => {
    const later = createTestApp(pool, { now: () => new Date('2026-10-20T14:00:00Z') });
    const { agent: patient } = await registeredClient(later);
    const periodOf = async (type) => {
      const { from, to } = (await patient.get(`/api/reports/${type}?date=2026-10-15`).expect(200)).body.report;
      return [from, to];
    };
    expect(await periodOf('daily')).toEqual(['2026-10-15', '2026-10-15']);
    expect(await periodOf('month-to-date')).toEqual(['2026-10-01', '2026-10-15']);
    expect(await periodOf('monthly')).toEqual(['2026-09-01', '2026-09-30']);
  });

  it('returns nulls for a period without readings', async () => {
    const empty = await report('daily?date=2025-06-02');
    expect(empty.summary).toMatchObject({ count: 0, minimum: null, maximum: null, average: null });
    expect(empty.readings).toEqual([]);
  });

  it('rejects invalid and future dates', async () => {
    await agent.get('/api/reports/daily?date=2025-13-01').expect(400);
    await agent.get('/api/reports/daily?date=2025-06-16').expect(400);
  });

  it("uses the patient's own today, not the server's", async () => {
    // 1 July 01:00 UTC is still 30 June in New York but already 1 July in Kolkata.
    const lateApp = createTestApp(pool, { now: () => new Date('2025-07-01T01:00:00Z') });
    const { agent: american } = await registeredClient(lateApp);
    const { agent: indian } = await registeredClient(lateApp, { timezone: 'Asia/Kolkata' });
    expect((await american.get('/api/reports/month-to-date')).body.report).toMatchObject({ from: '2025-06-01', to: '2025-06-30' });
    expect((await indian.get('/api/reports/month-to-date')).body.report).toMatchObject({ from: '2025-07-01', to: '2025-07-01' });
  });

  it('covers a custom range of up to a year', async () => {
    const range = await report('range?from=2025-05-31&to=2025-06-01');
    expect(range).toMatchObject({ type: 'range', from: '2025-05-31', to: '2025-06-01' });
    expect(range.summary).toMatchObject({ count: 2, average: 150 });
    await agent.get('/api/reports/range?from=2025-06-01').expect(400);
    await agent.get('/api/reports/range?from=2025-06-02&to=2025-06-01').expect(400);
    await agent.get('/api/reports/range?from=2023-01-01&to=2025-06-01').expect(400);
  });

  it('classifies by the personal target range', async () => {
    await agent.put('/api/account/preferences').send({ unit: 'mg/dL', targetLow: 60, targetHigh: 200, plan: [] }).expect(200);
    expect((await report('daily')).summary).toMatchObject({ low: 0, inRange: 2, high: 0 });
  });
});

describe('insights', () => {
  const insights = async (days) => (await agent.get(`/api/insights?days=${days}`).expect(200)).body.insights;

  it('compares the last N days, today included, with the N days before', async () => {
    const result = await insights(14); // 2-15 June against 19 May-1 June
    expect(result).toMatchObject({ from: '2025-06-02', to: '2025-06-15' });
    expect(result.summary).toMatchObject({ count: 3, average: 135 });
    expect(result.previous).toMatchObject({ from: '2025-05-19', to: '2025-06-01' });
    expect(result.previous.summary).toMatchObject({ count: 2, average: 150 });
    expect(result.estimatedA1c).toBeNull();
  });

  it('counts the streak, which today may not have joined yet', async () => {
    expect((await insights(7)).streak).toBe(2);
    const tomorrow = createTestApp(pool, { now: () => new Date('2025-06-16T14:00:00Z') });
    const later = createTestApp(pool, { now: () => new Date('2025-06-17T14:00:00Z') });
    const cookie = agent.jar.getCookies({ domain: '127.0.0.1', path: '/', secure: false, script: false }).toValueString();
    const streakAt = async (when) => (await request(when).get('/api/insights').set('Cookie', cookie).expect(200)).body.insights.streak;
    expect(await streakAt(tomorrow)).toBe(2);
    expect(await streakAt(later)).toBe(0);
  });

  it('accepts only the offered periods', async () => {
    await agent.get('/api/insights?days=8').expect(400);
  });
});
