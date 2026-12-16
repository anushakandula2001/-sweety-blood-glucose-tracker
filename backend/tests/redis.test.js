import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startReminderJob } from '../src/jobs/reminders.js';
import { cacheConnection } from '../src/redis.js';
import { createReminderService } from '../src/services/reminders.js';
import { createReportCache } from '../src/services/reportCache.js';
import { createTestApp, createTestPool, PASSWORD, reading, registeredClient, reset } from './helpers.js';

const { TEST_REDIS_URL } = process.env; // without it, only the tests that need no Redis run
let pool;
beforeAll(async () => {
  pool = await createTestPool();
});
beforeEach(() => reset(pool));
afterAll(() => pool?.end());

const logOf = async () => (await pool.query('SELECT reminder_date AS date, reading_count AS count, missing_slots AS missing FROM reminders')).rows;

describe('reminder log', () => {
  const evening = () => new Date('2025-06-16T00:30:00Z'); // 20:30 on 15 June in New York, 06:00 on 16 June in Kolkata

  it('holds patients with fewer than four readings once their evening has begun, once a day', async () => {
    const app = createTestApp(pool, { now: evening });
    const { agent, user } = await registeredClient(app);
    await agent.post('/api/readings').send(reading({ slot: 'after_lunch' })).expect(201);
    const { agent: done } = await registeredClient(app);
    for (const slot of ['morning', 'after_breakfast', 'after_lunch', 'after_dinner']) await done.post('/api/readings').send(reading({ slot })).expect(201);
    await registeredClient(app, { timezone: 'Asia/Kolkata' }); // still morning there

    const reminders = createReminderService(pool, evening);
    expect(await reminders.logDue(21)).toEqual([]); // too early for everyone
    expect(await reminders.logDue(20)).toEqual([
      { userId: user.id, date: '2025-06-15', readingCount: 1, missingSlots: ['morning', 'after_breakfast', 'after_dinner'] },
    ]);
    expect(await reminders.logDue(20)).toEqual([]);
    expect(await logOf()).toHaveLength(1);
  });

  it.runIf(TEST_REDIS_URL)('is written by the BullMQ job', async () => {
    await registeredClient(createTestApp(pool));
    const job = startReminderJob({ redisUrl: TEST_REDIS_URL, reminders: createReminderService(pool, evening), fromHour: 20 });
    try {
      await job.scheduled;
      expect(await job.queue.getJobSchedulers()).toMatchObject([{ key: 'hourly', pattern: '0 * * * *' }]);
      const finished = new Promise((resolve, reject) => {
        job.worker.on('completed', (_job, result) => resolve(result));
        job.worker.on('failed', (_job, error) => reject(error));
      });
      await job.queue.add('log-reminders', {});
      expect(await finished).toBe(1);
      expect(await logOf()).toEqual([{ date: '2025-06-15', count: 0, missing: ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'] }]);
    } finally {
      await job.queue.obliterate({ force: true });
      await job.stop();
    }
  });
});

describe('report cache', () => {
  it('lets reports work as usual while Redis is missing', async () => {
    const redis = cacheConnection('redis://127.0.0.1:1'); // nothing listens there
    const { agent } = await registeredClient(createTestApp(pool, { redis }));
    for (const count of [1, 2]) {
      await agent.post('/api/readings').send(reading({ slot: count === 1 ? 'morning' : 'after_lunch' })).expect(201);
      const response = await agent.get('/api/reports/daily').expect(200);
      expect(response.headers['x-cache']).toBe('MISS');
      expect(response.body.report.summary.count).toBe(count);
    }
    redis.disconnect();
  });

  describe.runIf(TEST_REDIS_URL)('with Redis', () => {
    let redis;
    let agent;
    beforeAll(async () => {
      redis = cacheConnection(TEST_REDIS_URL);
      await new Promise((resolve) => redis.once('ready', resolve));
    });
    beforeEach(async () => {
      ({ agent } = await registeredClient(createTestApp(pool, { redis })));
    });
    afterAll(() => redis?.disconnect());

    const daily = async () => {
      const { headers, body } = await agent.get('/api/reports/daily').expect(200);
      return [headers['x-cache'], body.report.summary.count, body.report.summary.average];
    };

    it('answers a repeated report from Redis until a reading is added, changed or deleted', async () => {
      const { id } = (await agent.post('/api/readings').send(reading({ value: 100 })).expect(201)).body.reading;
      expect(await daily()).toEqual(['MISS', 1, 100]);
      expect(await daily()).toEqual(['HIT', 1, 100]);
      await agent.post('/api/readings').send(reading({ value: 200, slot: 'after_lunch' })).expect(201);
      expect(await daily()).toEqual(['MISS', 2, 150]);
      expect(await daily()).toEqual(['HIT', 2, 150]);
      await agent.put(`/api/readings/${id}`).send(reading({ value: 120 })).expect(200);
      expect(await daily()).toEqual(['MISS', 2, 160]);
      await agent.delete(`/api/readings/${id}`).expect(204);
      expect(await daily()).toEqual(['MISS', 1, 200]);
      // A refused change leaves the cache alone.
      await agent.post('/api/readings').send(reading({ slot: 'after_lunch' })).expect(409);
      expect(await daily()).toEqual(['HIT', 1, 200]);
    });

    it('notices readings saved by an experiment, and a new target range', async () => {
      const { id } = (await agent.post('/api/experiments').send({ title: 'Rice?', conditionA: 'Rice' }).expect(201)).body.experiment;
      expect((await daily())[1]).toBe(0);
      await agent.post(`/api/experiments/${id}/trials`).send({ condition: 'a', reading: reading({ time: '09:50' }) }).expect(201);
      expect(await daily()).toEqual(['MISS', 1, 110]);
      await agent.put('/api/account/preferences').send({ unit: 'mg/dL', targetLow: 120, targetHigh: 200, plan: [] }).expect(200);
      expect((await agent.get('/api/reports/daily')).body.report.summary).toMatchObject({ low: 1, inRange: 0 });
    });

    it('keeps patients apart and leaves nothing behind after the account is deleted', async () => {
      await agent.post('/api/readings').send(reading({ value: 100 })).expect(201);
      await daily();
      const { agent: other } = await registeredClient(createTestApp(pool, { redis }));
      const response = await other.get('/api/reports/daily').expect(200);
      expect([response.headers['x-cache'], response.body.report.summary.count]).toEqual(['MISS', 0]);
      const { id } = (await agent.get('/api/auth/me')).body.user;
      expect(await redis.exists(`sweety:reports:${id}`)).toBe(1);
      expect(await redis.ttl(`sweety:reports:${id}`)).toBeGreaterThan(0);
      await agent.delete('/api/account').send({ password: PASSWORD }).expect(204);
      expect(await redis.exists(`sweety:reports:${id}`)).toBe(0);
    });

    it('does not store a report that was built before a change', async () => {
      const cache = createReportCache(redis);
      const stale = await cache.get('race', 'daily', async () => {
        await cache.clear('race'); // a reading changes while the report is being built
        return 'old';
      });
      expect(stale).toEqual({ report: 'old', hit: false });
      expect(await cache.get('race', 'daily', async () => 'new')).toEqual({ report: 'new', hit: false });
      expect(await cache.get('race', 'daily', async () => 'newer')).toEqual({ report: 'new', hit: true });
      await cache.clear('race');
    });
  });
});
