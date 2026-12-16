import { minutesOfDay } from './dates.js';
import { nextSlot, SLOTS, slotLabel } from './glucose.js';

const NEARBY_MINUTES = 90;

/** The day's four slots in order, each with its reading or the time planned for it, if any. */
export const daySlots = (readings, plan) =>
  SLOTS.map(({ value: slot }) => ({
    slot,
    reading: readings.find((reading) => reading.slot === slot),
    time: plan.find((check) => check.slot === slot)?.time,
  }));

/** A sensible first choice for "When was it taken?", leaving out slots that already have a reading. */
export function suggestSlot(time, plan, taken = []) {
  const free = SLOTS.map((slot) => slot.value).filter((slot) => !taken.includes(slot));
  const distance = (check) => Math.abs(minutesOfDay(check.time) - minutesOfDay(time));
  const nearest = plan.filter((check) => free.includes(check.slot)).sort((a, b) => distance(a) - distance(b))[0];
  if (nearest && distance(nearest) <= NEARBY_MINUTES) return nearest.slot;
  const byClock = ['09:30', '13:00', '18:00', '24:00'].findIndex((end) => time < end);
  const places = free.map((slot) => SLOTS.findIndex((item) => item.value === slot));
  const place = places.find((index) => index >= byClock) ?? places.at(-1) ?? byClock;
  return SLOTS[place].value;
}

/** Meals for an experiment, each named by the slot before it. */
const MEALS = [
  { value: 'morning', label: 'Breakfast', end: '10:30' },
  { value: 'after_breakfast', label: 'Lunch', end: '16:00' },
  { value: 'after_lunch', label: 'Dinner', end: '24:00' },
];
/** Meals that can still be tried on a day: nothing may be recorded yet before or after them. */
export const freeMeals = (readings) =>
  MEALS.filter(({ value }) => !readings.some(({ slot }) => slot === value || slot === nextSlot(value)));
export const suggestMeal = (time, meals) => (meals.find(({ end }) => time < end) ?? meals.at(-1))?.value;

// Times have no zone, so they follow the phone.
function alarm({ uid, date, time, summary, rule = [] }) {
  const day = date.replaceAll('-', '');
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@sweety`,
    `DTSTAMP:${day}T000000Z`,
    `DTSTART:${day}T${time.replace(':', '')}00`,
    'DURATION:PT10M',
    ...rule,
    // Backslash, comma and semicolon have a meaning in this format.
    `SUMMARY:${summary.replace(/[\\,;]/g, '\\$&')}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Time for your glucose check',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
  ];
}
const calendar = (events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sweety//Daily plan//EN', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');

/** A calendar file with a daily alarm for each check. */
export const planCalendar = (plan, date) =>
  calendar(
    plan.map(({ time, slot }) =>
      alarm({ uid: `${time.replace(':', '')}-${slot}`, date, time, summary: `Glucose check: ${slotLabel(slot)}`, rule: ['RRULE:FREQ=DAILY'] }),
    ),
  );

/** A calendar file with one alarm, for the second check of an experiment. */
export const checkCalendar = ({ date, time }, name) =>
  calendar([alarm({ uid: `second-check-${date}-${time.replace(':', '')}`, date, time, summary: `Second glucose check: ${name}` })]);
