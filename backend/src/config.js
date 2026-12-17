import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
try {
  process.loadEnvFile(envFile);
} catch (error) {
  if (error.code !== 'ENOENT') throw error; // .env is optional; real env vars always win
}

function integer(name, fallback, min, max = Infinity) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    const allowed = max === Infinity ? `of at least ${min}` : `from ${min} to ${max}`;
    throw new Error(`${name} must be a whole number ${allowed}, got "${raw}"`);
  }
  return value;
}

function boolean(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  if (raw !== 'true' && raw !== 'false') throw new Error(`${name} must be "true" or "false", got "${raw}"`);
  return raw === 'true';
}

export function loadConfig() {
  const production = process.env.NODE_ENV === 'production';
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Copy backend/.env.example to backend/.env, or set it in the environment.');
  }
  return {
    production,
    port: integer('PORT', 4000, 1),
    databaseUrl: process.env.DATABASE_URL,
    databaseSsl: boolean('DATABASE_SSL', false),
    sessionDays: integer('SESSION_DAYS', 7, 1),
    cookieSecure: boolean('COOKIE_SECURE', production),
    redisUrl: process.env.REDIS_URL || null, // optional: report cache and reminder job
    reminderHour: integer('REMINDER_HOUR', 20, 0, 23),
    trustProxy: integer('TRUST_PROXY', 0, 0),
    rateLimits: production || boolean('RATE_LIMITS', true), // always on in production
  };
}
