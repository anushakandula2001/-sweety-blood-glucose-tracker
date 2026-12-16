import { Redis } from 'ioredis';

/** A connection for BullMQ, which waits for Redis to come back instead of giving up. */
export const queueConnection = (url) => silent(new Redis(url, { maxRetriesPerRequest: null }), 'Job queue');

/** A connection for the cache. A slow or missing Redis must never hold up a request, so commands fail at once. */
export const cacheConnection = (url) =>
  silent(new Redis(url, { maxRetriesPerRequest: 0, enableOfflineQueue: false, commandTimeout: 500 }), 'Report cache');

/** Says once that Redis is missing, and once that it is back, instead of at every attempt. */
function silent(redis, name) {
  let down = false;
  redis.on('error', (error) => {
    if (!down) console.error(`${name}: Redis cannot be reached (${error.code ?? error.message}). Trying again in the background.`);
    down = true;
  });
  redis.on('ready', () => {
    if (down) console.log(`${name}: connected to Redis again.`);
    down = false;
  });
  return redis;
}
