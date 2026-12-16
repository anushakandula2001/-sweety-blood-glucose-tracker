import { addDays, localDateTime, minutesBetween } from '../lib/dates.js';
import { DUE_MINUTES } from './experiments.js';
import { MAX_READINGS_PER_DAY } from './readings.js';

const USUAL_DAYS = 30;
const USUAL_READINGS = 5; // fewer do not show what is usual
const GAP_DAYS = 14;
const GAP_READINGS = 3;
const MOMENTS = ['after_meal', 'fasting', 'bedtime', 'before_meal'];

/**
 * The one most useful thing a reading shows, compared with the patient's own readings.
 * `history` holds the readings of the last month up to this one's day.
 */
export function findLesson(reading, history) {
  const earlier = history.filter(
    (item) => item.id !== reading.id && `${item.date} ${item.time}` <= `${reading.date} ${reading.time}`,
  );
  if (reading.context === 'after_meal') {
    const before = earlier.findLast((item) => {
      const gap = minutesBetween(item, reading);
      return item.context === 'before_meal' && gap >= 30 && gap <= 240;
    });
    if (before) return { type: 'meal', change: reading.value - before.value, before: before.value, time: before.time };
  }
  const { context } = reading;
  const same = earlier.filter((item) => item.context === context);
  if (same.length < USUAL_READINGS) return { type: 'learning', context, needed: USUAL_READINGS - same.length };
  const usual = Math.round(same.reduce((sum, { value }) => sum + value, 0) / same.length);
  return { type: 'usual', context, usual, difference: reading.value - usual, count: same.length };
}

/** With only four strips a day, the moment that is checked least teaches the most. */
export function findGap(recent) {
  const counts = MOMENTS.map((context) => ({ context, count: recent.filter((item) => item.context === context).length }));
  const least = counts.reduce((best, item) => (item.count < best.count ? item : best));
  return least.count < GAP_READINGS ? { type: 'gap', ...least, days: GAP_DAYS } : null;
}

export function createLessonService(now, readings, experiments) {
  return {
    async forReading(user, reading) {
      return findLesson(reading, await readings.listRange(user.id, { from: addDays(reading.date, -USUAL_DAYS), to: reading.date }));
    },

    /** What to do next to learn the most, or null. */
    async next(user) {
      const { date } = localDateTime(user.timezone, now());
      const [all, recent] = await Promise.all([
        experiments.list(user),
        readings.listRange(user.id, { from: addDays(date, 1 - GAP_DAYS), to: date }),
      ]);
      const brief = ({ id, title, conditionA, conditionB, remaining }) => ({ id, title, conditionA, conditionB, remaining });

      for (const experiment of all) {
        const trial = experiment.trials.find(({ state }) => state === 'waiting');
        if (trial) return { type: 'waiting', experiment: brief(experiment), trial, dueMinutes: DUE_MINUTES };
      }
      const free = MAX_READINGS_PER_DAY - recent.filter((reading) => reading.date === date).length;
      if (free <= 0) return null;
      const active = all.find((experiment) => !experiment.finished && experiment.remaining > 0);
      if (active && free >= 2) return { type: 'continue', experiment: brief(active), condition: active.nextCondition };
      // Someone new should simply record; advice starts once there is something to go on.
      if (recent.length < USUAL_READINGS) return null;
      return findGap(recent) ?? (all.length === 0 ? { type: 'first_experiment' } : null);
    },
  };
}
