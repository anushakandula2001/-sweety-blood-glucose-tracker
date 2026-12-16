import { addDays, localDateTime, minutesBetween } from '../lib/dates.js';
import { nextSlot, SLOTS } from '../lib/slots.js';
import { DUE_MINUTES } from './experiments.js';

const USUAL_DAYS = 30;
const USUAL_READINGS = 5; // fewer do not show what is usual
const GAP_DAYS = 14;
const GAP_READINGS = 3;
const MOST_TELLING = ['after_lunch', 'after_dinner', 'after_breakfast', 'morning']; // decides between equal counts

/**
 * The one most useful thing a reading shows, compared with the patient's own readings.
 * `history` holds the readings of the last month up to this one's day.
 */
export function findLesson(reading, history) {
  const earlier = history.filter(
    (item) => item.id !== reading.id && `${item.date} ${item.time}` <= `${reading.date} ${reading.time}`,
  );
  if (reading.slot === 'after_breakfast') {
    const before = earlier.findLast((item) => {
      const gap = minutesBetween(item, reading);
      return item.slot === 'morning' && gap >= 30 && gap <= 240;
    });
    if (before) return { type: 'meal', change: reading.value - before.value, before: before.value, time: before.time };
  }
  const { slot } = reading;
  const same = earlier.filter((item) => item.slot === slot);
  if (same.length < USUAL_READINGS) return { type: 'learning', slot, needed: USUAL_READINGS - same.length };
  const usual = Math.round(same.reduce((sum, { value }) => sum + value, 0) / same.length);
  return { type: 'usual', slot, usual, difference: reading.value - usual, count: same.length };
}

/** With only four strips a day, the slot that is checked least teaches the most. `free` are today's open slots. */
export function findGap(recent, free = SLOTS) {
  const counts = MOST_TELLING.filter((slot) => free.includes(slot)).map((slot) => ({
    slot,
    count: recent.filter((item) => item.slot === slot).length,
  }));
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
      const used = recent.filter((reading) => reading.date === date).map((reading) => reading.slot);
      const free = SLOTS.filter((slot) => !used.includes(slot));
      if (free.length === 0) return null;
      const active = all.find((experiment) => !experiment.finished && experiment.remaining > 0);
      const hasRoom = free.some((slot) => free.includes(nextSlot(slot))); // for the checks before and after one meal
      if (active && hasRoom) return { type: 'continue', experiment: brief(active), condition: active.nextCondition };
      // Someone new should simply record; advice starts once there is something to go on.
      if (recent.length < USUAL_READINGS) return null;
      return findGap(recent, free) ?? (all.length === 0 ? { type: 'first_experiment' } : null);
    },
  };
}
