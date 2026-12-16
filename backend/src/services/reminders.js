import { localDateTime } from '../lib/dates.js';
import { MAX_READINGS_PER_DAY, SLOTS } from '../lib/slots.js';

export function createReminderService(pool, now) {
  return {
    /**
     * Writes a line in the reminder log for every patient whose evening has begun (`fromHour` on their own clock)
     * with fewer than four readings. Running it again the same day adds nobody twice. Resolves to the new lines.
     */
    async logDue(fromHour) {
      const { rows: zones } = await pool.query(`SELECT DISTINCT timezone FROM users WHERE role = 'patient'`);
      const added = [];
      for (const { timezone } of zones) {
        const { date, time } = localDateTime(timezone, now());
        if (Number(time.slice(0, 2)) < fromHour) continue;
        const { rows } = await pool.query(
          `INSERT INTO reminders (user_id, reminder_date, reading_count, missing_slots)
           SELECT users.id, $2, count(readings.id),
                  ARRAY(SELECT slot FROM unnest($3::text[]) WITH ORDINALITY AS item (slot, place)
                         WHERE slot <> ALL (array_remove(array_agg(readings.slot), NULL)) ORDER BY place)
             FROM users LEFT JOIN readings ON readings.user_id = users.id AND readings.reading_date = $2
            WHERE users.role = 'patient' AND users.timezone = $1
            GROUP BY users.id HAVING count(readings.id) < $4
           ON CONFLICT DO NOTHING
           RETURNING user_id AS "userId", reminder_date AS date, reading_count AS "readingCount", missing_slots AS "missingSlots"`,
          [timezone, date, SLOTS, MAX_READINGS_PER_DAY],
        );
        added.push(...rows);
      }
      return added;
    },
  };
}
