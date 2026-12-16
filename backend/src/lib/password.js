import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcrypt';

const scryptAsync = promisify(scrypt);
const ROUNDS = 12;
/** bcrypt ignores everything after this many bytes, so longer passwords are refused instead of silently cut. */
export const MAX_PASSWORD_BYTES = 72;

// The same password can be typed as different bytes on different devices; NFKC makes them equal.
const normalize = (password) => password.normalize('NFKC');
export const passwordFits = (password) => Buffer.byteLength(normalize(password)) <= MAX_PASSWORD_BYTES;

export const hashPassword = (password) => bcrypt.hash(normalize(password), ROUNDS);

/** Accounts made before the app used bcrypt have a scrypt hash, which is replaced at the next login. */
export const isOldHash = (stored) => stored.startsWith('scrypt$');

async function verifyOldHash(password, stored) {
  const [, N, r, p, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const cost = { N: Number(N), r: Number(r), p: Number(p), maxmem: 256 * N * r };
  return timingSafeEqual(await scryptAsync(normalize(password), Buffer.from(salt, 'base64'), expected.length, cost), expected);
}

export async function verifyPassword(password, stored) {
  if (isOldHash(stored)) return verifyOldHash(password, stored);
  return passwordFits(password) && bcrypt.compare(normalize(password), stored);
}
