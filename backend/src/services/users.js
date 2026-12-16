import { withTransaction } from '../db.js';
import { AppError, invalid, unauthenticated } from '../lib/errors.js';
import { hashPassword, isOldHash, passwordFits, verifyPassword } from '../lib/password.js';

export const USER_COLUMNS = `id, full_name AS "fullName", email, role, timezone, unit,
  target_low AS "targetLow", target_high AS "targetHigh", plan`;

export function createUserService(pool) {
  // Checked when the email is unknown, so both cases take the same time to answer.
  const decoyHash = hashPassword('no account uses this password');

  async function checkPassword(userId, password, field) {
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (!rows[0]) throw unauthenticated();
    if (!(await verifyPassword(password, rows[0].password_hash))) throw invalid({ [field]: 'This password is incorrect.' });
  }

  return {
    async register({ fullName, email, password, timezone, role = 'patient' }) {
      const passwordHash = await hashPassword(password);
      const { rows } = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, timezone, role) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (lower(email)) DO NOTHING RETURNING ${USER_COLUMNS}`,
        [fullName, email, passwordHash, timezone, role],
      );
      if (!rows[0]) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', {
          email: 'An account with this email already exists.',
        });
      }
      return rows[0];
    },

    async login({ email, password }) {
      const { rows } = await pool.query(
        `SELECT ${USER_COLUMNS}, password_hash AS "passwordHash" FROM users WHERE lower(email) = $1`,
        [email],
      );
      const matches = await verifyPassword(password, rows[0]?.passwordHash ?? (await decoyHash));
      if (!rows[0] || !matches) throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
      const { passwordHash, ...user } = rows[0];
      if (isOldHash(passwordHash) && passwordFits(password)) {
        await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1 AND password_hash = $3', [
          user.id,
          await hashPassword(password),
          passwordHash,
        ]);
      }
      return user;
    },

    async updateProfile(userId, { fullName, timezone }) {
      const { rows } = await pool.query(
        `UPDATE users SET full_name = $2, timezone = $3, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
        [userId, fullName, timezone],
      );
      if (!rows[0]) throw unauthenticated();
      return rows[0];
    },

    async updatePreferences(userId, { unit, targetLow, targetHigh, plan }) {
      const { rows } = await pool.query(
        `UPDATE users SET unit = $2, target_low = $3, target_high = $4, plan = $5, updated_at = now()
          WHERE id = $1 RETURNING ${USER_COLUMNS}`,
        [userId, unit, targetLow, targetHigh, JSON.stringify(plan)],
      );
      if (!rows[0]) throw unauthenticated();
      return rows[0];
    },

    /** Also logs out every device, including this one; the route starts a fresh session. */
    async changePassword(userId, { currentPassword, newPassword }) {
      await checkPassword(userId, currentPassword, 'currentPassword');
      const passwordHash = await hashPassword(newPassword);
      await withTransaction(pool, async (client) => {
        await client.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [userId, passwordHash]);
        await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      });
    },

    async deleteAccount(userId, { password }) {
      await checkPassword(userId, password, 'password');
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    },
  };
}
