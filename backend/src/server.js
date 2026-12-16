import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { startReminderJob } from './jobs/reminders.js';
import { migrate } from './migrate.js';
import { cacheConnection } from './redis.js';
import { createReminderService } from './services/reminders.js';

const config = loadConfig();
const pool = createPool(config);

try {
  const applied = await migrate(pool);
  if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);
} catch (error) {
  console.error('Could not prepare the database:', error.message || error.code);
  process.exit(1);
}

const redis = config.redisUrl ? cacheConnection(config.redisUrl) : null;
const { app, sessions } = createApp({ pool, redis, config });
const reminderJob =
  config.redisUrl &&
  startReminderJob({ redisUrl: config.redisUrl, reminders: createReminderService(pool, () => new Date()), fromHour: config.reminderHour });
if (!config.redisUrl) console.log('REDIS_URL is not set: reports are not cached and the daily reminder job is off.');

const server = app.listen(config.port, (error) => {
  if (error) {
    console.error('Could not start the server:', error.message);
    process.exit(1);
  }
  console.log(`Sweety is listening on http://localhost:${config.port}`);
});

const cleanup = setInterval(
  () => sessions.deleteExpired().catch((error) => console.error('Session cleanup failed:', error.message)),
  60 * 60 * 1000,
);

function shutDown() {
  clearInterval(cleanup);
  server.close(async () => {
    await reminderJob?.stop();
    redis?.disconnect();
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref(); // do not hang on a stuck connection
}
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
