import { parseSpokenNumber } from './speech.js';
import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, daysInMonth, formatDate, minutesOfDay, nowIn, shiftMonth } from './dates.js';
import { fromMgdl, statusOf, toMgdl, validateReading } from './glucose.js';
import { daySlots, freeMeals, planCalendar, suggestMeal, suggestSlot } from './plan.js';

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
  const valid = { value: '110', date: '2025-06-15', time: '09:00', slot: 'morning', notes: '' };
  const RANGE = 'Value must be between 40 and 600 mg/dl.';
  it.each([
    [{}, 'mg/dL', {}],
    [{ value: ' ' }, 'mg/dL', { value: 'Please enter a glucose value.' }],
    [{ value: '39' }, 'mg/dL', { value: RANGE }],
    [{ value: '40' }, 'mg/dL', {}],
    [{ value: '600' }, 'mg/dL', {}],
    [{ value: '601' }, 'mg/dL', { value: RANGE }],
    [{ value: '99.5' }, 'mg/dL', { value: RANGE }],
    [{ value: '5.6' }, 'mmol/L', {}],
    [{ value: '110' }, 'mmol/L', { value: 'Value must be between 2.2 and 33.3 mmol/L.' }], // mg/dL typed by mistake
    [{ date: '2025-06-16' }, 'mg/dL', { date: 'Date cannot be in the future.' }],
    [{ time: '10:01' }, 'mg/dL', { time: 'Time cannot be in the future.' }],
    [{ date: '2025-06-14', time: '23:00' }, 'mg/dL', {}],
    [{ slot: null }, 'mg/dL', { slot: 'Choose when the reading was taken.' }],
  ])('validates %j in %s', (changes, unit, errors) => {
    expect(validateReading({ ...valid, ...changes }, now, unit)).toEqual(errors);
  });

  it('allows one reading per slot and four per day', () => {
    const others = [{ slot: 'after_lunch' }, { slot: 'after_breakfast' }, { slot: 'after_dinner' }];
    const check = (slot, readings) => validateReading({ ...valid, slot }, now, 'mg/dL', { others: readings });
    expect(check('morning', others)).toEqual({});
    expect(check('after_lunch', others)).toEqual({ slot: 'You already have an After lunch reading for this date.' });
    expect(check('morning', [{ slot: 'morning' }])).toEqual({ slot: 'You already have a Morning (fasting) reading for this date.' });
    expect(check('morning', [...others, { slot: 'morning' }])).toEqual({ date: 'You can add only 4 readings per day.' });
  });
});

describe('daily plan', () => {
  const plan = [
    { time: '07:00', slot: 'morning' },
    { time: '13:40', slot: 'after_lunch' },
    { time: '21:00', slot: 'after_dinner' },
  ];
  const ALL = ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'];

  it('always shows the four slots in order, with the reading or the planned time', () => {
    const reading = { id: 'r', time: '09:45', slot: 'morning' };
    expect(daySlots([reading], plan)).toEqual([
      { slot: 'morning', reading, time: '07:00' },
      { slot: 'after_breakfast', reading: undefined, time: undefined },
      { slot: 'after_lunch', reading: undefined, time: '13:40' },
      { slot: 'after_dinner', reading: undefined, time: '21:00' },
    ]);
  });

  it('suggests a slot from the plan first, then from the clock, and never a taken one', () => {
    expect(suggestSlot('12:30', plan)).toBe('after_lunch');
    expect(['08:00', '10:30', '15:00', '22:00'].map((time) => suggestSlot(time, []))).toEqual(ALL);
    expect(suggestSlot('08:00', plan, ['morning'])).toBe('after_breakfast');
    expect(suggestSlot('22:00', plan, ['after_dinner'])).toBe('after_lunch');
    expect(suggestSlot('22:00', plan, ALL)).toBe('after_dinner');
  });

  it('offers only meals whose readings before and after are both free', () => {
    const labels = (...slots) => freeMeals(slots.map((slot) => ({ slot }))).map((meal) => meal.label);
    expect(labels()).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    expect(labels('morning')).toEqual(['Lunch', 'Dinner']);
    expect(labels('after_breakfast')).toEqual(['Dinner']);
    expect(labels('morning', 'after_lunch')).toEqual([]);
    expect(suggestMeal('08:00', freeMeals([{ slot: 'morning' }]))).toBe('after_breakfast');
    expect(suggestMeal('12:00', [])).toBeUndefined();
  });

  it('writes a daily calendar alert for each check', () => {
    const file = planCalendar(plan, '2025-06-15');
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(file).toContain('DTSTART:20250615T070000\r\n');
    expect(file).toContain('RRULE:FREQ=DAILY\r\n');
    expect(file).toContain('SUMMARY:Glucose check: Morning (fasting)\r\n');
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
