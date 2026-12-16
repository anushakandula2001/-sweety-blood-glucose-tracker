import { parseSpokenNumber } from './speech.js';
import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, daysInMonth, formatDate, minutesOfDay, nowIn, shiftMonth } from './dates.js';
import { fromMgdl, statusOf, toMgdl, validateReading } from './glucose.js';
import { daySlots, openChecks, planCalendar, suggestContext } from './plan.js';

describe('dates', () => {
  it('reads the clock in the patient’s time zone', () => {
    const instant = new Date('2025-01-01T02:30:00Z');
    expect(nowIn('America/New_York', instant)).toEqual({ date: '2024-12-31', time: '21:30' });
    expect(nowIn('Asia/Kolkata', instant)).toEqual({ date: '2025-01-01', time: '08:00' });
  });

  it('never shifts a stored date when formatting it', () => {
    expect(formatDate('2025-06-01')).toMatch(/\b1\b/);
  });

  it('moves across months and years', () => {
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
    expect(daysBetween('2024-12-30', '2025-01-02')).toBe(3);
    expect(shiftMonth('2025-01-31', 1)).toBe('2025-02-01');
    expect(shiftMonth('2025-01-15', -1)).toBe('2024-12-01');
    expect(daysInMonth('2024-02-01')).toBe(29);
    expect(minutesOfDay('13:45')).toBe(825);
  });
});

describe('units', () => {
  it('converts for display', () => {
    expect(fromMgdl(100, 'mg/dL')).toBe('100');
    expect(fromMgdl(100, 'mmol/L')).toBe('5.6');
    expect(fromMgdl(180, 'mmol/L')).toBe('10.0');
  });

  it('gives back every mmol/L value exactly as typed', () => {
    for (let tenths = 12; tenths <= 333; tenths += 1) {
      const text = (tenths / 10).toFixed(1);
      expect(fromMgdl(toMgdl(text, 'mmol/L'), 'mmol/L')).toBe(text);
    }
  });

  it('never changes a stored value that was not edited', () => {
    for (let value = 20; value <= 600; value += 1) {
      expect(toMgdl(fromMgdl(value, 'mmol/L'), 'mmol/L', value)).toBe(value);
    }
  });

  it('accepts a decimal comma and rejects anything else', () => {
    expect(toMgdl('5,6', 'mmol/L')).toBe(101);
    for (const text of ['', 'abc', '-5', '1e2', '99.5']) expect(toMgdl(text, 'mg/dL')).toBeNaN();
    expect(toMgdl('5.55', 'mmol/L')).toBeNaN();
  });
});

describe('readings', () => {
  it.each([
    [79, 'low'],
    [80, 'inRange'],
    [160, 'inRange'],
    [161, 'high'],
  ])('classes %i as %s for a personal target of 80 to 160', (value, status) => {
    expect(statusOf(value, { low: 80, high: 160 })).toBe(status);
  });

  const now = { date: '2025-06-15', time: '10:00' };
  const valid = { value: '110', date: '2025-06-15', time: '09:00', notes: '' };
  it.each([
    [{}, 'mg/dL', []],
    [{ value: '' }, 'mg/dL', ['value']],
    [{ value: '19' }, 'mg/dL', ['value']],
    [{ value: '601' }, 'mg/dL', ['value']],
    [{ value: '99.5' }, 'mg/dL', ['value']],
    [{ value: '5.6' }, 'mmol/L', []],
    [{ value: '110' }, 'mmol/L', ['value']], // mg/dL typed by mistake
    [{ date: '2025-06-16' }, 'mg/dL', ['date']],
    [{ time: '10:01' }, 'mg/dL', ['time']],
    [{ date: '2025-06-14', time: '23:00' }, 'mg/dL', []],
  ])('validates %j in %s', (changes, unit, fields) => {
    expect(Object.keys(validateReading({ ...valid, ...changes }, now, unit))).toEqual(fields);
  });
});

describe('daily plan', () => {
  const plan = [
    { time: '07:00', context: 'fasting' },
    { time: '13:00', context: 'before_meal' },
    { time: '22:00', context: 'bedtime' },
  ];
  const reading = (time, context) => ({ id: time, time, context });

  it('ticks off a check of the same kind, whatever the time', () => {
    expect(openChecks([reading('09:45', 'fasting')], plan).map((check) => check.time)).toEqual(['13:00', '22:00']);
  });

  it('otherwise ticks off a check close in time, but not a distant one', () => {
    expect(openChecks([reading('13:30', 'other')], plan).map((check) => check.time)).toEqual(['07:00', '22:00']);
    expect(openChecks([reading('17:00', 'other')], plan)).toHaveLength(3);
  });

  it('always fills exactly four places, in time order', () => {
    expect(daySlots([], []).map((slot) => slot.kind)).toEqual(['free', 'free', 'free', 'free']);
    expect(daySlots([reading('10:00', 'other')], plan).map((slot) => slot.time)).toEqual(['07:00', '10:00', '13:00', '22:00']);
    const extra = ['01:00', '02:00', '03:00'].map((time) => reading(time, 'other'));
    expect(daySlots(extra, plan).map((slot) => slot.time)).toEqual(['01:00', '02:00', '03:00', '22:00']);
    const full = ['01:00', '02:00', '03:00', '04:00'].map((time) => reading(time, 'other'));
    expect(daySlots(full, plan).every((slot) => slot.kind === 'reading')).toBe(true);
  });

  it('suggests a moment from the plan first, then from the clock', () => {
    expect(suggestContext('13:40', plan)).toBe('before_meal');
    expect(suggestContext('08:00', [])).toBe('fasting');
    expect(suggestContext('23:00', [])).toBe('bedtime');
  });

  it('writes a daily calendar alert for each check', () => {
    const file = planCalendar(plan, '2025-06-15');
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(file).toContain('DTSTART:20250615T070000\r\n');
    expect(file).toContain('RRULE:FREQ=DAILY\r\n');
    expect(file).toContain('SUMMARY:Glucose check: Fasting\r\n');
  });
});

describe('spoken numbers', () => {
  it.each([
    ['one hundred and twenty three', '123'], ['one twenty three', '123'], ['ninety-eight', '98'], ['a hundred and five', '105'],
    ['two hundred', '200'], ['one thirteen', '113'], ['5 point 6', '5.6'], ['my sugar is 142 today', '142'],
    ['12,5', '12.5'], ['one oh five', '105'], ['one two three', '123'], ['five point six', '5.6'], ['hello', null],
  ])('reads "%s" as %s', (said, expected) => {
    expect(parseSpokenNumber(said)).toBe(expected);
  });
});
