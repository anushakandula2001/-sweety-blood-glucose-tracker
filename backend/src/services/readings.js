import { withTransaction } from '../db.js';
import { localDateTime } from '../lib/dates.js';
import { AppError, invalid, notFound, unauthenticated } from '../lib/errors.js';

export const MAX_READINGS_PER_DAY = 4;
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000; // the patient's device may run slightly ahead of the server

const COLUMNS = `id, reading_date AS date, to_char(reading_time, 'HH24:MI') AS time,
  value_mgdl AS value, context, notes, tags`;

// Every query here filters on user_id: a reading owned by someone else looks like one that does not exist.
export function createReadingService(pool, now) {
  function rejectFuture(user, { date, time }) {
    const latest = localDateTime(user.timezone, new Date(now().getTime() + CLOCK_TOLERANCE_MS));
    if (date > latest.date) throw invalid({ date: 'The date cannot be in the future.' });
    if (date === latest.date && time > latest.time) throw invalid({ time: 'The time cannot be in the future.' });
  }

  /** Serialises one patient's writes, so counting a day's readings and then inserting is safe. */
  async function lockUser(client, userId) {
    const { rowCount } = await client.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
    if (!rowCount) throw unauthenticated();
  }

  async function findFreeSlot(client, userId, date) {
    const { rows } = await client.query(
      `SELECT slot FROM generate_series(1, $3::int) AS slot
        WHERE slot NOT IN (SELECT slot FROM readings WHERE user_id = $1 AND reading_date = $2)
        ORDER BY slot LIMIT 1`,
      [userId, date, MAX_READINGS_PER_DAY],
    );
    if (!rows[0]) {
      const message = `You already have ${MAX_READINGS_PER_DAY} readings for this day. Edit or delete one, or choose another date.`;
      throw new AppError(409, 'DAILY_LIMIT_REACHED', message, { date: message });
    }
    return rows[0].slot;
  }

  return {
    async list(user, { from, to, context, status, page, pageSize }) {
      const where = `user_id = $1 AND ($2::date IS NULL OR reading_date >= $2) AND ($3::date IS NULL OR reading_date <= $3)
        AND ($4::text IS NULL OR context = $4)
        AND ($5::text IS NULL OR $5 = CASE WHEN value_mgdl < $6 THEN 'low' WHEN value_mgdl > $7 THEN 'high' ELSE 'inRange' END)`;
      const filters = [user.id, from ?? null, to ?? null, context ?? null, status ?? null, user.targetLow, user.targetHigh];
      const [{ rows: readings }, { rows: totals }] = await Promise.all([
        pool.query(
          `SELECT ${COLUMNS} FROM readings WHERE ${where}
            ORDER BY reading_date DESC, reading_time DESC, id LIMIT $8 OFFSET $9`,
          [...filters, pageSize, (page - 1) * pageSize],
        ),
        pool.query(`SELECT count(*)::int AS total FROM readings WHERE ${where}`, filters),
      ]);
      const { total } = totals[0];
      return { readings, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
    },

    /** Every reading in an inclusive date range, oldest first. Without dates, every reading. */
    async listRange(userId, { from, to }) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM readings WHERE user_id = $1
            AND ($2::date IS NULL OR reading_date >= $2) AND ($3::date IS NULL OR reading_date <= $3)
          ORDER BY reading_date, reading_time, id`,
        [userId, from ?? null, to ?? null],
      );
      return rows;
    },

    /** Days in a row with at least one reading. Today may still be empty without ending the streak. */
    async streak(userId, today) {
      const { rows } = await pool.query(
        // Consecutive days share the same "day + position from the end", so each run becomes one group.
        `WITH days AS (SELECT DISTINCT reading_date AS day FROM readings WHERE user_id = $1 AND reading_date <= $2),
              runs AS (SELECT day, day + (row_number() OVER (ORDER BY day DESC))::int AS run FROM days)
         SELECT count(*)::int AS length FROM runs GROUP BY run HAVING max(day) >= $2::date - 1`,
        [userId, today],
      );
      return rows[0]?.length ?? 0;
    },

    async get(userId, id) {
      const { rows } = await pool.query(`SELECT ${COLUMNS} FROM readings WHERE id = $1 AND user_id = $2`, [id, userId]);
      if (!rows[0]) throw notFound('Reading not found.');
      return rows[0];
    },

    lockUser,

    /** Adds a reading inside the caller's transaction, which must already hold the user lock. */
    async insert(client, user, input) {
      rejectFuture(user, input);
      if (input.clientId) {
        // The device is sending this again because it never saw our first answer.
        const { rows } = await client.query(`SELECT ${COLUMNS} FROM readings WHERE user_id = $1 AND client_id = $2`, [user.id, input.clientId]);
        if (rows[0]) return rows[0];
      }
      const slot = await findFreeSlot(client, user.id, input.date);
      const { rows } = await client.query(
        `INSERT INTO readings (user_id, reading_date, reading_time, slot, value_mgdl, context, notes, tags, client_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
        [user.id, input.date, input.time, slot, input.value, input.context, input.notes, input.tags, input.clientId ?? null],
      );
      return rows[0];
    },

    async create(user, input) {
      return withTransaction(pool, async (client) => {
        await lockUser(client, user.id);
        return this.insert(client, user, input);
      });
    },

    async update(user, id, input) {
      rejectFuture(user, input);
      return withTransaction(pool, async (client) => {
        await lockUser(client, user.id);
        const { rows: existing } = await client.query(
          'SELECT reading_date AS date, slot FROM readings WHERE id = $1 AND user_id = $2',
          [id, user.id],
        );
        if (!existing[0]) throw notFound('Reading not found.');
        const slot =
          existing[0].date === input.date ? existing[0].slot : await findFreeSlot(client, user.id, input.date);
        const { rows } = await client.query(
          `UPDATE readings SET reading_date = $3, reading_time = $4, slot = $5, value_mgdl = $6,
                  context = $7, notes = $8, tags = $9, updated_at = now()
            WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
          [id, user.id, input.date, input.time, slot, input.value, input.context, input.notes, input.tags],
        );
        return rows[0];
      });
    },

    async remove(userId, id) {
      const { rowCount } = await pool.query('DELETE FROM readings WHERE id = $1 AND user_id = $2', [id, userId]);
      if (!rowCount) throw notFound('Reading not found.');
    },
  };
}
