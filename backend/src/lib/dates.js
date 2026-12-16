// Calendar dates are "YYYY-MM-DD" strings and times "HH:MM", so they sort and compare as text.

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The date and time shown on a clock in `timeZone` at the given instant. */
export function localDateTime(timeZone, instant) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function addDays(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

const toMinutes = ({ date, time }) => Date.parse(`${date}T${time}:00Z`) / 60_000;

/** Minutes from one local date and time to another, as the patient's clock shows them. */
export const minutesBetween = (start, end) => toMinutes(end) - toMinutes(start);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** From the 1st of the month up to and including `date`. */
export function monthToDate(date) {
  return { from: `${date.slice(0, 7)}-01`, to: date };
}

/** The whole calendar month before the one containing `date`. */
export function previousMonth(date) {
  const [year, month] = date.split('-').map(Number);
  // Day 0 of a month is the last day of the month before it.
  const to = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
  return { from: `${to.slice(0, 7)}-01`, to };
}
