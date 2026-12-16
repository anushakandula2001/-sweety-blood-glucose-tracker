import { api } from './api.js';

/*
 * What Sweety keeps on the device, so that recording works without a connection:
 *  - the profile and today's readings, to show the Today page;
 *  - the outbox: new readings waiting to be sent, separately for each account.
 * Logging out removes all of it.
 */
const PROFILE = 'sweety-profile';
const TODAY = 'sweety-today';
const outboxKey = (userId) => `sweety-outbox-${userId}`;

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // storage is full or blocked
  }
}
function erase(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage is blocked, so nothing was kept either.
  }
}

export const loadProfile = () => read(PROFILE, null);
export const saveProfile = (user) => write(PROFILE, user);
export const loadToday = (userId, date) => {
  const saved = read(TODAY, null);
  if (saved?.userId !== userId || saved.date !== date) return [];
  return saved.readings.filter((reading) => reading.slot); // a copy from before slots existed is no longer useful
};
export const saveToday = (userId, date, readings) => write(TODAY, { userId, date, readings });
export function forgetProfile() {
  erase(PROFILE);
  erase(TODAY);
}

// ---------- Outbox ----------
const listeners = new Set();
const cache = new Map(); // keeps getSnapshot stable for React
const EMPTY = [];
const changed = () => listeners.forEach((listener) => listener());
if (typeof window !== 'undefined') {
  window.addEventListener('storage', () => {
    cache.clear(); // another tab changed it
    changed();
  });
}
function store(userId, entries) {
  const saved = entries.length ? write(outboxKey(userId), entries) : (erase(outboxKey(userId)), true);
  if (saved) {
    cache.set(userId, entries);
    changed();
  }
  return saved;
}

export const outbox = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  list(userId) {
    if (!cache.has(userId)) cache.set(userId, read(outboxKey(userId), EMPTY));
    return cache.get(userId);
  },
  /** Adds a reading, or replaces it if it was already waiting. Returns false if this device cannot store it. */
  add: (userId, body) =>
    store(userId, [...outbox.list(userId).filter((entry) => entry.body.clientId !== body.clientId), { body, problem: null }]),
  remove: (userId, clientId) => store(userId, outbox.list(userId).filter((entry) => entry.body.clientId !== clientId)),
  clear: (userId) => store(userId, EMPTY),
};

async function sendAll(userId) {
  let sent = 0;
  if (!outbox.list(userId).some((entry) => !entry.problem)) return 0;
  // Another account may have logged in from another tab. Never send one person's readings to someone else.
  const owner = await api.get('/auth/me').catch(() => null);
  if (owner?.user.id !== userId) return 0;
  for (const { body, problem } of outbox.list(userId)) {
    if (problem) continue; // waiting for the patient to decide
    try {
      await api.post('/readings', body);
      outbox.remove(userId, body.clientId);
      sent += 1;
    } catch (error) {
      // Temporary: keep everything and try again later. Sending twice is safe because of clientId.
      if (error.unreachable || error.status >= 500 || [401, 403, 429].includes(error.status)) break;
      // Refused, for example because the day filled up meanwhile. Never drop it silently.
      const message = Object.values(error.fields)[0] ?? error.message;
      store(userId, outbox.list(userId).map((entry) => (entry.body.clientId === body.clientId ? { ...entry, problem: message } : entry)));
    }
  }
  return sent;
}

let sending = null;
/** Sends waiting readings and resolves to how many it saved. A call during another run waits for it and counts none. */
export async function flushOutbox(userId) {
  if (sending) {
    await sending;
    return 0;
  }
  sending = sendAll(userId).finally(() => {
    sending = null;
  });
  return sending;
}

/** A random UUID, also on plain-http addresses where crypto.randomUUID is missing. */
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
