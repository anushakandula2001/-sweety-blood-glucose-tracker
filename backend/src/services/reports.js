import { statusOf } from '../lib/glucose.js';

/**
 * Statistics over a list of readings. The average weighs every reading equally
 * (it is not an average of daily averages) and is rounded to one decimal.
 */
export function summarize(readings, target) {
  const values = readings.map((reading) => reading.value);
  const count = values.length;
  const sum = values.reduce((total, value) => total + value, 0);
  const statuses = { low: 0, inRange: 0, high: 0 };
  for (const value of values) statuses[statusOf(value, target)] += 1;
  return {
    count,
    minimum: count ? Math.min(...values) : null,
    maximum: count ? Math.max(...values) : null,
    average: count ? Math.round((sum * 10) / count) / 10 : null,
    ...statuses,
    daysWithReadings: new Set(readings.map((reading) => reading.date)).size,
  };
}

export function summarizeDays(readings, target) {
  const byDate = Map.groupBy(readings, (reading) => reading.date);
  return [...byDate].map(([date, dayReadings]) => ({ date, ...summarize(dayReadings, target) }));
}

export function buildReport(type, { from, to }, readings, { targetLow, targetHigh }) {
  const target = { targetLow, targetHigh };
  return {
    type,
    from,
    to,
    unit: 'mg/dL',
    target: { low: targetLow, high: targetHigh },
    summary: summarize(readings, target),
    days: summarizeDays(readings, target),
    readings,
  };
}
