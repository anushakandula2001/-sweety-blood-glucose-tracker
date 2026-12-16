// Dates are "YYYY-MM-DD" and times "HH:MM", always on the patient's own clock.

/** The current date and time in the patient's time zone, which may differ from the device's. */
export function nowIn(timeZone, instant = new Date()) {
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
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// Formatting in UTC keeps the stored day and time exactly as they are.
const format = (instant, options) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }).format(instant);

export const formatDate = (date, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  format(new Date(`${date}T00:00:00Z`), options);

export const formatLongDate = (date) =>
  formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const formatTime = (time) =>
  format(new Date(`2000-01-01T${time}:00Z`), { hour: 'numeric', minute: '2-digit' });

export const daysInMonth = (date) => {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
};

export function addDays(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

const toMinutes = ({ date, time }) => Date.parse(`${date}T${time}:00Z`) / 60_000;
export const minutesBetween = (start, end) => toMinutes(end) - toMinutes(start);
/** The local date and time `minutes` after another one. */
export function addMinutes(start, minutes) {
  const [date, time] = new Date((toMinutes(start) + minutes) * 60_000).toISOString().split('T');
  return { date, time: time.slice(0, 5) };
}

/** The first day of the month `months` away from the month containing `date`. */
export function shiftMonth(date, months) {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}

/** "Today", "Yesterday", or the date itself. */
export function formatDay(date, today) {
  const full = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (date === today) return `Today, ${formatDate(date, { day: 'numeric', month: 'long' })}`;
  return date === addDays(today, -1) ? `Yesterday, ${formatDate(date, { day: 'numeric', month: 'long' })}` : full;
}

export const minutesOfDay = (time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

export function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
