import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { createPool, withTransaction } from './db.js';

const directory = new URL('../migrations/', import.meta.url);
const LOCK_ID = 727274; // arbitrary; stops two starting instances migrating at once

/** Applies every migrations/*.sql file not yet applied, in name order, all or nothing. */
export async function migrate(pool) {
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  return withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));
    const pending = files.filter((name) => !done.has(name));
    for (const name of pending) {
      await client.query(await readFile(new URL(name, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    return pending;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(loadConfig());
  try {
    const applied = await migrate(pool);
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
  } catch (error) {
    console.error('Migration failed:', error.message || error.code);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
