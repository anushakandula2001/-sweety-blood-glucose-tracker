import request from 'supertest';
import '../src/config.js'; // loads backend/.env
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';

// 15 June 2025, 10:00 in New York and 19:30 in Kolkata.
export const NOW = new Date('2025-06-15T14:00:00Z');
export const PASSWORD = 'correct horse battery';

export async function createTestPool() {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('Set TEST_DATABASE_URL (see backend/.env.example) to run the API tests.');
  // The tests erase all data, so refuse to run against anything else.
  if (!new URL(databaseUrl).pathname.endsWith('_test')) throw new Error('The TEST_DATABASE_URL database name must end in "_test".');
  const pool = createPool({ databaseUrl, databaseSsl: process.env.DATABASE_SSL === 'true' });
  await migrate(pool);
  return pool;
}

export const reset = (pool) => pool.query('TRUNCATE users CASCADE');

export function createTestApp(pool, { config, redis, now = () => NOW } = {}) {
  return createApp({
    pool,
    redis,
    now,
    config: { sessionDays: 7, cookieSecure: false, trustProxy: 0, rateLimits: false, ...config },
  }).app;
}

/** A client that keeps its cookies and sends the header the API requires. */
export const client = (app) => request.agent(app).set('X-Requested-With', 'sweety');

let counter = 0;
export async function registeredClient(app, overrides = {}) {
  const agent = client(app);
  const body = {
    fullName: 'Asha Rao',
    email: `patient${++counter}@example.com`,
    password: PASSWORD,
    timezone: 'America/New_York',
    ...overrides,
  };
  const response = await agent.post('/api/auth/register').send(body).expect(201);
  return { agent, email: body.email, user: response.body.user };
}

export const reading = (overrides = {}) => ({
  value: 110,
  date: '2025-06-15',
  time: '08:00',
  slot: 'morning',
  notes: '',
  ...overrides,
});
