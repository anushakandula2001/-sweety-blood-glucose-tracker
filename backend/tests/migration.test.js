import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestPool } from './helpers.js';

const SCHEMA = 'migration_check'; // apart from the tables of the other tests
let pool;
let client;
const run = async (name) => client.query(await readFile(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));

beforeAll(async () => {
  pool = await createTestPool();
  client = await pool.connect();
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
});
afterAll(async () => {
  await client?.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; RESET search_path`);
  client?.release();
  await pool?.end();
});

it('moves old readings and plans into the fixed slots without losing any', async () => {
  for (const name of ['001_initial_schema', '002_preferences', '003_learning_and_sharing']) await run(name);
  const plan = [['07:00', 'fasting'], ['13:00', 'before_meal'], ['20:00', 'after_meal'], ['22:30', 'bedtime']].map(([time, context]) => ({ time, context }));
  const { rows } = await client.query(
    `INSERT INTO users (full_name, email, password_hash, timezone, plan) VALUES ('A', 'a@example.com', 'x', 'UTC', $1), ('B', 'b@example.com', 'x', 'UTC', '[]') RETURNING id`,
    [JSON.stringify(plan)],
  );
  const days = {
    '2025-01-01': [['07:00', 'fasting'], ['12:30', 'before_meal'], ['14:30', 'after_meal'], ['22:00', 'bedtime']],
    '2025-01-02': [['20:00', 'after_meal'], ['22:30', 'bedtime']], // both would like "after dinner"
    '2025-01-03': [['13:00', 'after_meal']],
    '2025-01-04': [['08:00', 'other'], ['08:00', 'other'], ['08:00', 'other'], ['08:00', 'other']],
    '2025-01-05': [['06:30', 'fasting'], ['09:30', 'after_meal'], ['19:00', 'before_meal']],
  };
  for (const [date, readings] of Object.entries(days)) {
    for (const [index, [time, context]] of readings.entries()) {
      await client.query(
        'INSERT INTO readings (user_id, reading_date, reading_time, slot, value_mgdl, context) VALUES ($1, $2, $3, $4, 25, $5)',
        [rows[0].id, date, time, index + 1, context],
      );
    }
  }

  await run('004_fixed_slots');

  const { rows: moved } = await client.query(
    `SELECT reading_date AS date, array_agg(slot ORDER BY reading_time, slot) AS slots FROM readings GROUP BY 1 ORDER BY 1`,
  );
  expect(Object.fromEntries(moved.map(({ date, slots }) => [date, slots]))).toEqual({
    '2025-01-01': ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'],
    '2025-01-02': ['after_lunch', 'after_dinner'],
    '2025-01-03': ['after_lunch'],
    '2025-01-04': ['after_breakfast', 'after_dinner', 'after_lunch', 'morning'],
    '2025-01-05': ['morning', 'after_breakfast', 'after_lunch'],
  });
  expect((await client.query('SELECT count(*)::int AS count FROM reading_old_contexts')).rows[0].count).toBe(14);
  expect((await client.query('SELECT plan FROM users ORDER BY email')).rows.map((user) => user.plan)).toEqual([
    [
      { time: '07:00', slot: 'morning' },
      { time: '13:00', slot: 'after_breakfast' },
      { time: '20:00', slot: 'after_lunch' },
      { time: '22:30', slot: 'after_dinner' },
    ],
    [],
  ]);

  // Old values below 40 stay, new ones are refused.
  const insert = `INSERT INTO readings (user_id, reading_date, reading_time, slot, value_mgdl) VALUES ($1, '2025-02-01', '08:00', 'morning', $2)`;
  await expect(client.query(insert, [rows[0].id, 39])).rejects.toThrow(/readings_value_range/);
  await client.query(insert, [rows[0].id, 40]);
  await expect(client.query(insert, [rows[0].id, 41])).rejects.toThrow(/readings_one_per_slot/);
});
