import { daysBetween, localDateTime } from '../lib/dates.js';
import { AppError, invalid, notFound } from '../lib/errors.js';

const MAX_ACTIVE = 20;
const ORDER = `array_position(ARRAY['morning', 'midday', 'evening', 'bedtime'], moment), name`;

export function createMedicationService(pool, now) {
  const todayOf = (user) => localDateTime(user.timezone, now()).date;

  return {
    /** Current medicines, each with whether it is ticked today. */
    async list(user) {
      const { rows } = await pool.query(
        `SELECT id, name, moment, EXISTS (
            SELECT 1 FROM medication_ticks WHERE medication_id = medications.id AND taken_on = $2) AS taken
           FROM medications WHERE user_id = $1 AND archived_at IS NULL ORDER BY ${ORDER}`,
        [user.id, todayOf(user)],
      );
      return rows;
    },

    async create(user, { name, moment }) {
      const { rows } = await pool.query(
        `INSERT INTO medications (user_id, name, moment, started_on)
         SELECT $1, $2, $3, $4 WHERE (SELECT count(*) FROM medications WHERE user_id = $1 AND archived_at IS NULL) < ${MAX_ACTIVE}
         RETURNING id, name, moment, false AS taken`,
        [user.id, name, moment, todayOf(user)],
      );
      if (!rows[0]) throw new AppError(409, 'TOO_MANY_MEDICATIONS', `You can list up to ${MAX_ACTIVE} medicines.`);
      return rows[0];
    },

    /** Takes it off the list but keeps its past ticks for the doctor's summary. */
    async archive(user, id) {
      const { rowCount } = await pool.query(
        'UPDATE medications SET archived_at = now() WHERE id = $1 AND user_id = $2 AND archived_at IS NULL',
        [id, user.id],
      );
      if (!rowCount) throw notFound('Medicine not found.');
    },

    async tick(user, id, date, taken) {
      if (date > todayOf(user)) throw invalid({ date: 'The date cannot be in the future.' });
      const { rowCount } = await pool.query('SELECT 1 FROM medications WHERE id = $1 AND user_id = $2 AND archived_at IS NULL', [id, user.id]);
      if (!rowCount) throw notFound('Medicine not found.');
      await pool.query(
        taken
          ? 'INSERT INTO medication_ticks (medication_id, taken_on) VALUES ($1, $2) ON CONFLICT DO NOTHING'
          : 'DELETE FROM medication_ticks WHERE medication_id = $1 AND taken_on = $2',
        [id, date],
      );
    },

    /** For each current medicine, on how many days of the period it was ticked. */
    async summarize(user, { from, to }) {
      const { rows } = await pool.query(
        `SELECT name, moment, GREATEST(started_on, $2) AS since,
                count(taken_on)::int AS ticked, COALESCE(bool_or(taken_on = $4), false) AS "tickedToday"
           FROM medications LEFT JOIN medication_ticks
             ON medication_id = id AND taken_on BETWEEN GREATEST(started_on, $2) AND $3
          WHERE user_id = $1 AND archived_at IS NULL AND started_on <= $3 GROUP BY id ORDER BY ${ORDER}`,
        [user.id, from, to, todayOf(user)],
      );
      return rows
        .map(({ name, moment, since, ticked, tickedToday }) => {
          // Today only counts once ticked: the day is not over yet.
          const days = daysBetween(since, to) + (to === todayOf(user) && !tickedToday ? 0 : 1);
          return { name, moment, ticked, days };
        })
        .filter(({ days }) => days > 0);
    },
  };
}
