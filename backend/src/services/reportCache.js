import { randomUUID } from 'node:crypto';

// Entries end by themselves as well, in case Redis was unreachable at the moment a reading changed.
const LIFETIME_SECONDS = 10 * 60;
const keyOf = (userId) => `sweety:reports:${userId}`;

// Gives the current version of the patient's hash, starting a new one if needed, and the wanted report if it is there.
const READ = `
  if redis.call('HSETNX', KEYS[1], 'version', ARGV[1]) == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[2])
  end
  return redis.call('HMGET', KEYS[1], 'version', ARGV[3])`;

// Stores a report only if nothing was cleared since it was read from the database.
const STORE_IF_CURRENT = `
  if redis.call('HGET', KEYS[1], 'version') == ARGV[1] then
    redis.call('HSET', KEYS[1], ARGV[2], ARGV[3])
  end`;

/**
 * Keeps finished reports in Redis: one hash per patient, deleted as a whole when a reading changes.
 * Without Redis (`redis` is null), or while it does not answer, every report comes from the database.
 */
export function createReportCache(redis) {
  // A cache failure is never the patient's problem.
  async function attempt(action) {
    try {
      return await action();
    } catch {
      return null;
    }
  }

  return {
    /** Resolves to { report, hit }. `name` must contain everything the report depends on besides the readings. */
    async get(userId, name, build) {
      if (!redis) return { report: await build(), hit: false };
      const key = keyOf(userId);
      const [version, saved] = (await attempt(() => redis.eval(READ, 1, key, randomUUID(), LIFETIME_SECONDS, name))) ?? [];
      if (saved) return { report: JSON.parse(saved), hit: true };
      const report = await build();
      if (version) await attempt(() => redis.eval(STORE_IF_CURRENT, 1, key, version, name, JSON.stringify(report)));
      return { report, hit: false };
    },

    async clear(userId) {
      if (redis) await attempt(() => redis.del(keyOf(userId)));
    },
  };
}
