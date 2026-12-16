import { MGDL_PER_MMOL, statusOf } from './glucose.js';

const CONTEXT_NAMES = { fasting: 'Fasting', before_meal: 'Before a meal', after_meal: 'After a meal', bedtime: 'Bedtime', other: 'Other' };
const TAG_NAMES = {
  active: 'Was active',
  large_meal: 'Large meal',
  sweet_food: 'Sweet food',
  poor_sleep: 'Slept badly',
  stress: 'Stressed',
  unwell: 'Unwell',
};
const STATUS_NAMES = { low: 'Low', inRange: 'In range', high: 'High' };

function cell(value) {
  let text = String(value ?? '');
  // Spreadsheets run text that starts like a formula; a leading apostrophe stops that.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(readings, user) {
  const rows = [
    ['Date', 'Time', 'mg/dL', 'mmol/L', 'Status', 'Taken', 'What was going on', 'Notes'],
    ...readings.map((reading) => [
      reading.date,
      reading.time,
      reading.value,
      (reading.value / MGDL_PER_MMOL).toFixed(1),
      STATUS_NAMES[statusOf(reading.value, user)],
      CONTEXT_NAMES[reading.context],
      reading.tags.map((tag) => TAG_NAMES[tag]).join('; '),
      reading.notes,
    ]),
  ];
  // The byte order mark makes Excel read the file as UTF-8.
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
