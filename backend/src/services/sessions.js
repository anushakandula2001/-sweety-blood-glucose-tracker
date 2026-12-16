import { createHash, randomBytes } from 'node:crypto';
import { USER_COLUMNS } from './users.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const COOKIE = 'sweety_session';
const hash = (token) => createHash('sha256').update(token).digest();

export function createSessionService(pool, config) {
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };

  return {
    async start(res, userId) {
      const token = randomBytes(32).toString('base64url');
      await pool.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
        [hash(token), userId, config.sessionDays],
      );
      res.cookie(COOKIE, token, { ...cookieOptions, maxAge: config.sessionDays * DAY_MS });
    },

    /** The logged-in user for this request, or null. */
    async findUser(req) {
      const token = req.cookies[COOKIE];
      if (typeof token !== 'string' || !token) return null;
      const { rows } = await pool.query(
        `SELECT ${USER_COLUMNS} FROM sessions JOIN users ON users.id = sessions.user_id
          WHERE token_hash = $1 AND expires_at > now()`,
        [hash(token)],
      );
      return rows[0] ?? null;
    },

    async end(req, res) {
      const token = req.cookies[COOKIE];
      if (typeof token === 'string') await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
      res.clearCookie(COOKIE, cookieOptions);
    },

    clearCookie: (res) => res.clearCookie(COOKIE, cookieOptions),
    deleteExpired: () => pool.query('DELETE FROM sessions WHERE expires_at <= now()'),
  };
}
