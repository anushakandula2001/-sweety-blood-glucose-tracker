import { withTransaction } from '../db.js';
import { localDateTime } from '../lib/dates.js';
import { AppError, invalid, notFound, unauthenticated } from '../lib/errors.js';
import { dayFullMessage, MAX_READINGS_PER_DAY, slotTakenMessage, USUAL_TIMES } from '../lib/slots.js';

const CLOCK_TOLERANCE_MS = 5 * 60 * 1000; // the patient's device may run slightly ahead of the server

const COLUMNS = `id, reading_date AS date, to_char(reading_time, 'HH24:MI') AS time,
  value_mgdl AS value, slot, notes, tags`;

// Every query here filters on user_id: a reading owned by someone else looks like one that does not exist.
// `onChange(userId)` runs after each committed change, to clear what was worked out from the old readings.
export function createReadingService(pool, now, onChange = async () => {}) {
  function rejectFuture(user, { date, time }) {
    const latest = localDateTime(user.timezone, new Date(now().getTime() + CLOCK_TOLERANCE_MS));
    if (date > latest.date) throw invalid({ date: 'Date cannot be in the future.' });
    if (date === latest.date && time > latest.time) throw invalid({ time: 'Time cannot be in the future.' });
  }

  const timeFor = (user, { date, slot }) => {
    const today = localDateTime(user.timezone, now());
    return date === today.date ? today.time : USUAL_TIMES[slot];
  };

  /** Serialises one patient's writes, so counting a day's readings and then inserting is safe. */
  async function lockUser(client, userId) {
    const { rowCount } = await client.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
    if (!rowCount) throw unauthenticated();
  }

  /** Runs `work` in a transaction that holds the patient's lock, then reports the change. */
  async function changeReadings(userId, work) {
    const result = await withTransaction(pool, async (client) => {
      await lockUser(client, userId);
      return work(client);
    });
    await onChange(userId);
    return result;
  }

  /** Refuses a date and slot that are already in use, apart from the reading being edited. */
  async function requireFreeSlot(client, userId, { date, slot }, editedId = null) {
    const { rows } = await client.query(
      'SELECT slot FROM readings WHERE user_id = $1 AND reading_date = $2 AND id IS DISTINCT FROM $3',
      [userId, date, editedId],
    );
    if (rows.length >= MAX_READINGS_PER_DAY) throw new AppError(409, 'DAILY_LIMIT_REACHED', dayFullMessage, { date: dayFullMessage });
    if (rows.some((row) => row.slot === slot)) {
      const message = slotTakenMessage(slot);
      throw new AppError(409, 'SLOT_TAKEN', message, { slot: message });
    }
  }

  return {
    async list(user, { from, to, slot, status, page, limit }) {
      const where = `user_id = $1 AND ($2::date IS NULL OR reading_date >= $2) AND ($3::date IS NULL OR reading_date <= $3)
        AND ($4::text IS NULL OR slot = $4)
        AND ($5::text IS NULL OR $5 = CASE WHEN value_mgdl < $6 THEN 'low' WHEN value_mgdl > $7 THEN 'high' ELSE 'inRange' END)`;
      const filters = [user.id, from ?? null, to ?? null, slot ?? null, status ?? null, user.targetLow, user.targetHigh];
      const [{ rows: readings }, { rows: totals }] = await Promise.all([
        pool.query(
          `SELECT ${COLUMNS} FROM readings WHERE ${where}
            ORDER BY reading_date DESC, reading_time DESC, id LIMIT $8 OFFSET $9`,
          [...filters, limit, (page - 1) * limit],
        ),
        pool.query(`SELECT count(*)::int AS total FROM readings WHERE ${where}`, filters),
      ]);
      const { total } = totals[0];
      return { readings, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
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

    changeReadings,

    /** Adds a reading inside the caller's transaction, started by changeReadings. */
    async insert(client, user, fields) {
      const input = { ...fields, time: fields.time ?? timeFor(user, fields) };
      rejectFuture(user, input);
      if (input.clientId) {
        // The device is sending this again because it never saw our first answer.
        const { rows } = await client.query(`SELECT ${COLUMNS} FROM readings WHERE user_id = $1 AND client_id = $2`, [user.id, input.clientId]);
        if (rows[0]) return rows[0];
      }
      await requireFreeSlot(client, user.id, input);
      const { rows } = await client.query(
        `INSERT INTO readings (user_id, reading_date, reading_time, slot, value_mgdl, notes, tags, client_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUMNS}`,
        [user.id, input.date, input.time, input.slot, input.value, input.notes, input.tags, input.clientId ?? null],
      );
      return rows[0];
    },

    async create(user, input) {
      return changeReadings(user.id, (client) => this.insert(client, user, input));
    },

    async update(user, id, changes) {
      return changeReadings(user.id, async (client) => {
        const { rows: existing } = await client.query(`SELECT ${COLUMNS} FROM readings WHERE id = $1 AND user_id = $2`, [id, user.id]);
        if (!existing[0]) throw notFound('Reading not found.');
        const input = { ...changes, time: changes.time ?? existing[0].time };
        rejectFuture(user, input);
        await requireFreeSlot(client, user.id, input, id);
        const { rows } = await client.query(
          `UPDATE readings SET reading_date = $3, reading_time = $4, slot = $5, value_mgdl = $6,
                  notes = $7, tags = $8, updated_at = now()
            WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
          [id, user.id, input.date, input.time, input.slot, input.value, input.notes, input.tags],
        );
        return rows[0];
      });
    },

    async remove(userId, id) {
      const { rowCount } = await pool.query('DELETE FROM readings WHERE id = $1 AND user_id = $2', [id, userId]);
      if (!rowCount) throw notFound('Reading not found.');
      await onChange(userId);
    },
  };
}
