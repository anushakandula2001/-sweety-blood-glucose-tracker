import pg from 'pg';

// Keep DATE columns as "YYYY-MM-DD". The driver's default turns them into JS Dates at
// the server's midnight, which can shift the day.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export function createPool({ databaseUrl, databaseSsl }) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: databaseSsl ? true : undefined,
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  return pool;
}

export async function withTransaction(pool, work) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((rollbackError) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    client.release(broken);
  }
}
