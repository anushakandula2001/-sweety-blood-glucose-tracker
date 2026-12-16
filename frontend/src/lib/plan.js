import { minutesOfDay } from './dates.js';
import { contextLabel, MAX_PER_DAY } from './glucose.js';

const NEARBY_MINUTES = 90;

/** Planned checks with no reading yet. A reading completes the check of the same kind, or else one close in time. */
export function openChecks(readings, plan) {
  let open = [...plan];
  const complete = (matches) => {
    const index = open.findIndex(matches);
    if (index >= 0) open = open.toSpliced(index, 1);
    return index >= 0;
  };
  const unmatched = readings.filter((reading) => !complete((check) => check.context === reading.context));
  for (const reading of unmatched) {
    complete((check) => Math.abs(minutesOfDay(check.time) - minutesOfDay(reading.time)) <= NEARBY_MINUTES);
  }
  return open;
}

/** The day's four places in time order: readings, then what is still planned, then free places. */
export function daySlots(readings, plan) {
  const room = Math.max(0, MAX_PER_DAY - readings.length);
  // With less room than planned checks, the later ones matter most.
  const planned = room ? openChecks(readings, plan).slice(-room) : [];
  const timed = [
    ...readings.map((reading) => ({ kind: 'reading', time: reading.time, reading })),
    ...planned.map((check) => ({ kind: 'planned', time: check.time, check })),
  ].sort((a, b) => a.time.localeCompare(b.time));
  return [...timed, ...Array.from({ length: room - planned.length }, () => ({ kind: 'free' }))];
}

/** A sensible first choice for "When was it taken?". */
export function suggestContext(time, checks) {
  const distance = (check) => Math.abs(minutesOfDay(check.time) - minutesOfDay(time));
  const nearest = checks.toSorted((a, b) => distance(a) - distance(b))[0];
  if (nearest && distance(nearest) <= NEARBY_MINUTES) return nearest.context;
  if (time >= '04:00' && time < '09:30') return 'fasting';
  return time >= '21:30' || time < '04:00' ? 'bedtime' : 'before_meal';
}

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
    plan.map(({ time, context }) =>
      alarm({ uid: `${time.replace(':', '')}-${context}`, date, time, summary: `Glucose check: ${contextLabel(context)}`, rule: ['RRULE:FREQ=DAILY'] }),
    ),
  );

/** A calendar file with one alarm, for the second check of an experiment. */
export const checkCalendar = ({ date, time }, name) =>
  calendar([alarm({ uid: `second-check-${date}-${time.replace(':', '')}`, date, time, summary: `Second glucose check: ${name}` })]);
