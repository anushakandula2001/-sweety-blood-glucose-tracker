import { CONTEXTS, TAGS } from '../lib/schemas.js';
import { summarize, summarizeDays } from './reports.js';

// An A1C estimate from only a few readings would mislead, so it needs at least this much data.
export const A1C_DAYS = 90;
export const A1C_MIN_READINGS = 30;
export const A1C_MIN_DAYS = 14;

/** The ADAG formula that laboratories use to relate average glucose (mg/dL) to A1C (%). */
export function estimateA1c({ count, daysWithReadings, average }) {
  if (count < A1C_MIN_READINGS || daysWithReadings < A1C_MIN_DAYS) return null;
  return Math.round(((average + 46.7) / 28.7) * 10) / 10;
}

/**
 * Plain facts that stand out in the period. Each rule needs several readings, so one
 * unusual value never becomes a "pattern". They describe and never advise.
 */
export function findPatterns(byContext, summary) {
  const patterns = [];
  const total = (context) => byContext.find((entry) => entry.context === context);

  for (const { context, count, low } of byContext) {
    if (low >= 3) patterns.push({ type: 'repeated_low', context, matching: low, count });
  }
  for (const { context, count, high } of byContext) {
    if (count >= 5 && high / count >= 0.5) patterns.push({ type: 'often_high', context, matching: high, count });
  }
  const before = total('before_meal');
  const after = total('after_meal');
  if (before?.count >= 5 && after?.count >= 5 && after.average - before.average >= 30) {
    patterns.push({ type: 'meal_rise', difference: Math.round(after.average - before.average) });
  }
  if (summary.count >= 10 && summary.inRange / summary.count >= 0.7) {
    patterns.push({ type: 'mostly_in_range', matching: summary.inRange, count: summary.count });
  }
  return patterns;
}

const average = (readings) => readings.reduce((total, { value }) => total + value, 0) / readings.length;

/**
 * What goes along with higher or lower readings. Compares only readings from the same moment
 * of the day, since a bedtime reading and a fasting one differ anyway.
 */
export function findHabits(readings) {
  const habits = [];
  for (const context of CONTEXTS) {
    const sameMoment = readings.filter((reading) => reading.context === context);
    for (const tag of TAGS) {
      const tagged = sameMoment.filter((reading) => reading.tags.includes(tag));
      const others = sameMoment.filter((reading) => !reading.tags.includes(tag));
      if (tagged.length < 4 || others.length < 4) continue;
      const difference = Math.round(average(tagged) - average(others));
      if (Math.abs(difference) >= 20) habits.push({ context, tag, difference, count: tagged.length, others: others.length });
    }
  }
  return habits.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference)).slice(0, 3);
}

/** Figures for each moment of the day that has readings. */
export const summarizeMoments = (readings, user) =>
  CONTEXTS.map((context) => ({
    context,
    ...summarize(readings.filter((reading) => reading.context === context), user),
  })).filter(({ count }) => count > 0);

/** `readings` must cover both the period and the equally long period before it. */
export function buildInsights({ days, period, previousPeriod, readings, a1cReadings, streak, user }) {
  const within = ({ from, to }) => readings.filter(({ date }) => date >= from && date <= to);
  const current = within(period);
  const summary = summarize(current, user);
  const byContext = summarizeMoments(current, user);
  return {
    days,
    ...period,
    summary,
    previous: { ...previousPeriod, summary: summarize(within(previousPeriod), user) },
    daily: summarizeDays(current, user),
    byContext,
    patterns: findPatterns(byContext, summary),
    habits: findHabits(current),
    estimatedA1c: estimateA1c(summarize(a1cReadings, user)),
    streak,
  };
}
