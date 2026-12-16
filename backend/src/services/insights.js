import { TAGS } from '../lib/schemas.js';
import { SLOTS } from '../lib/slots.js';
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
export function findPatterns(bySlot, summary) {
  const patterns = [];
  const total = (slot) => bySlot.find((entry) => entry.slot === slot);

  for (const { slot, count, low } of bySlot) {
    if (low >= 3) patterns.push({ type: 'repeated_low', slot, matching: low, count });
  }
  for (const { slot, count, high } of bySlot) {
    if (count >= 5 && high / count >= 0.5) patterns.push({ type: 'often_high', slot, matching: high, count });
  }
  const before = total('morning');
  const after = total('after_breakfast');
  if (before?.count >= 5 && after?.count >= 5 && after.average - before.average >= 30) {
    patterns.push({ type: 'breakfast_rise', difference: Math.round(after.average - before.average) });
  }
  if (summary.count >= 10 && summary.inRange / summary.count >= 0.7) {
    patterns.push({ type: 'mostly_in_range', matching: summary.inRange, count: summary.count });
  }
  return patterns;
}

const average = (readings) => readings.reduce((total, { value }) => total + value, 0) / readings.length;

/**
 * What goes along with higher or lower readings. Compares only readings from the same slot
 * of the day, since a morning reading and one after a meal differ anyway.
 */
export function findHabits(readings) {
  const habits = [];
  for (const slot of SLOTS) {
    const sameSlot = readings.filter((reading) => reading.slot === slot);
    for (const tag of TAGS) {
      const tagged = sameSlot.filter((reading) => reading.tags.includes(tag));
      const others = sameSlot.filter((reading) => !reading.tags.includes(tag));
      if (tagged.length < 4 || others.length < 4) continue;
      const difference = Math.round(average(tagged) - average(others));
      if (Math.abs(difference) >= 20) habits.push({ slot, tag, difference, count: tagged.length, others: others.length });
    }
  }
  return habits.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference)).slice(0, 3);
}

/** Figures for each slot that has readings. */
export const summarizeSlots = (readings, user) =>
  SLOTS.map((slot) => ({
    slot,
    ...summarize(readings.filter((reading) => reading.slot === slot), user),
  })).filter(({ count }) => count > 0);

/** `readings` must cover both the period and the equally long period before it. */
export function buildInsights({ days, period, previousPeriod, readings, a1cReadings, streak, user }) {
  const within = ({ from, to }) => readings.filter(({ date }) => date >= from && date <= to);
  const current = within(period);
  const summary = summarize(current, user);
  const bySlot = summarizeSlots(current, user);
  return {
    days,
    ...period,
    summary,
    previous: { ...previousPeriod, summary: summarize(within(previousPeriod), user) },
    daily: summarizeDays(current, user),
    bySlot,
    patterns: findPatterns(bySlot, summary),
    habits: findHabits(current),
    estimatedA1c: estimateA1c(summarize(a1cReadings, user)),
    streak,
  };
}
