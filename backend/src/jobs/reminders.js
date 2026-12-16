import { Queue, Worker } from 'bullmq';
import { queueConnection } from '../redis.js';

const QUEUE = 'sweety-reminders';

/**
 * Starts the daily reminder log as a BullMQ job. It runs every hour, because the evening begins at a different
 * moment in each time zone; the log itself allows one line per patient and day. Several servers can share one Redis:
 * BullMQ gives each run to only one of them.
 */
export function startReminderJob({ redisUrl, reminders, fromHour }) {
  const connection = queueConnection(redisUrl);
  const queue = new Queue(QUEUE, { connection });
  const worker = new Worker(
    QUEUE,
    async () => {
      const added = await reminders.logDue(fromHour);
      // Only the number: who it is about belongs in the database, not in a log file.
      if (added.length > 0) console.log(`Reminder log: ${added.length} patient(s) with fewer than 4 readings today.`);
      return added.length;
    },
    { connection },
  );
  worker.on('failed', (job, error) => console.error('Reminder job failed:', error.message));
  // Connection problems are reported by redis.js; without listeners they would stop the server.
  worker.on('error', () => {});
  queue.on('error', () => {});

  // Not awaited: the app must start even if Redis is not there yet.
  const scheduled = queue
    .upsertJobScheduler(
      'hourly',
      { pattern: '0 * * * *' },
      { name: 'log-reminders', opts: { attempts: 3, backoff: { type: 'exponential', delay: 10_000 }, removeOnComplete: 24, removeOnFail: 24 } },
    )
    .catch((error) => console.error('The reminder job could not be scheduled:', error.message));

  return {
    queue,
    worker,
    scheduled,
    async stop() {
      await worker.close();
      await queue.close();
      connection.disconnect();
    },
  };
}
