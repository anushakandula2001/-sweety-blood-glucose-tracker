import { describe, expect, it } from 'vitest';
import { isValidTimeZone, localDateTime, monthToDate, previousMonth } from '../src/lib/dates.js';
import { hashPassword, passwordFits, verifyPassword } from '../src/lib/password.js';
import { estimateA1c, findPatterns } from '../src/services/insights.js';
import { buildReport, summarize } from '../src/services/reports.js';

const TARGET = { targetLow: 70, targetHigh: 180 };
const values = (...list) => list.map((value) => ({ value }));

describe('dates', () => {
  it('gives each time zone its own calendar day', () => {
    const instant = new Date('2025-01-01T02:30:00Z');
    expect(localDateTime('America/New_York', instant)).toEqual({ date: '2024-12-31', time: '21:30' });
    expect(localDateTime('Asia/Kolkata', instant)).toEqual({ date: '2025-01-01', time: '08:00' });
  });

  it('writes midnight as 00:00, not 24:00', () => {
    expect(localDateTime('UTC', new Date('2025-03-01T00:00:00Z'))).toEqual({ date: '2025-03-01', time: '00:00' });
  });

  it.each([
    ['2025-06-15', '2025-05-01', '2025-05-31'],
    ['2025-01-31', '2024-12-01', '2024-12-31'],
    ['2024-03-31', '2024-02-01', '2024-02-29'],
    ['2025-03-01', '2025-02-01', '2025-02-28'],
  ])('finds the month before %s', (date, from, to) => {
    expect(previousMonth(date)).toEqual({ from, to });
  });

  it('runs month-to-date from the 1st', () => {
    expect(monthToDate('2025-06-15')).toEqual({ from: '2025-06-01', to: '2025-06-15' });
    expect(monthToDate('2025-06-01')).toEqual({ from: '2025-06-01', to: '2025-06-01' });
  });

  it('recognises valid time zones', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('summarize', () => {
  it('computes count, minimum, maximum and average', () => {
    expect(summarize(values(100, 150, 90), TARGET)).toMatchObject({ count: 3, minimum: 90, maximum: 150, average: 113.3 });
  });

  it('rounds the average half up to one decimal', () => {
    expect(summarize(values(100, 100, 100, 101), TARGET).average).toBe(100.3); // 100.25
  });

  it('puts 70 and 180 inside the target range', () => {
    expect(summarize(values(69, 70, 180, 181), TARGET)).toMatchObject({ low: 1, inRange: 2, high: 1 });
  });

  it('reports null, not zero, when there are no readings', () => {
    expect(summarize([], TARGET)).toMatchObject({ count: 0, minimum: null, maximum: null, average: null });
  });
});

describe('buildReport', () => {
  it('averages all readings, not the daily averages', () => {
    const report = buildReport('month-to-date', { from: '2025-06-01', to: '2025-06-02' }, [
      { date: '2025-06-01', value: 100 },
      { date: '2025-06-02', value: 200 },
      { date: '2025-06-02', value: 200 },
      { date: '2025-06-02', value: 200 },
    ], TARGET);
    expect(report.summary.average).toBe(175); // the average of the daily averages would be 150
    expect(report.summary.daysWithReadings).toBe(2);
    expect(report.days.map((day) => [day.date, day.average])).toEqual([
      ['2025-06-01', 100],
      ['2025-06-02', 200],
    ]);
  });
});

describe('insights', () => {
  it('estimates A1C only with enough data', () => {
    expect(estimateA1c({ count: 60, daysWithReadings: 30, average: 154 })).toBe(7); // the ADAG table: 154 mg/dL is 7%
    expect(estimateA1c({ count: 29, daysWithReadings: 29, average: 154 })).toBeNull();
    expect(estimateA1c({ count: 40, daysWithReadings: 13, average: 154 })).toBeNull();
  });

  const entry = (slot, count, average, low = 0, high = 0) => ({ slot, count, average, low, high });
  it('reports patterns only when several readings support them', () => {
    const quiet = [entry('after_dinner', 4, 100, 2), entry('morning', 5, 110), entry('after_breakfast', 4, 190, 0, 3)];
    expect(findPatterns(quiet, { count: 13, inRange: 8 })).toEqual([]);
    const clear = [entry('after_dinner', 6, 80, 3), entry('morning', 5, 110), entry('after_breakfast', 6, 185.4, 0, 3)];
    expect(findPatterns(clear, { count: 10, inRange: 7 })).toEqual([
      { type: 'repeated_low', slot: 'after_dinner', matching: 3, count: 6 },
      { type: 'often_high', slot: 'after_breakfast', matching: 3, count: 6 },
      { type: 'breakfast_rise', difference: 75 },
      { type: 'mostly_in_range', matching: 7, count: 10 },
    ]);
  });
});

describe('passwords', () => {
  it('uses bcrypt, verifies the right password only, and salts each hash', async () => {
    const [first, second] = await Promise.all([hashPassword('a long password'), hashPassword('a long password')]);
    expect(first).toMatch(/^\$2b\$12\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword('a long password', first)).toBe(true);
    expect(await verifyPassword('a wrong password', first)).toBe(false);
  });

  it('measures the 72-byte limit of bcrypt in bytes, not characters', () => {
    expect(passwordFits('x'.repeat(72))).toBe(true);
    expect(passwordFits('x'.repeat(73))).toBe(false);
    expect(passwordFits('é'.repeat(37))).toBe(false);
  });
});
