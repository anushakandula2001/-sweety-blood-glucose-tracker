// Values are stored and sent in mg/dL. The unit only changes what people see and type.
export const MAX_PER_DAY = 4;
export const GLUCOSE_MIN = 40;
export const GLUCOSE_MAX = 600;
// Beyond these, international guidance asks for prompt action whatever the personal target is.
export const VERY_LOW = 54;
export const LOW = 70;
export const VERY_HIGH = 250;
const MGDL_PER_MMOL = 18.018;

/** The four moments of a day, in order. Each holds one reading. `usual` is the time offered for a past day. */
export const SLOTS = [
  { value: 'morning', label: 'Morning (fasting)', usual: '07:00' },
  { value: 'after_breakfast', label: 'After breakfast', usual: '10:00' },
  { value: 'after_lunch', label: 'After lunch', usual: '15:00' },
  { value: 'after_dinner', label: 'After dinner', usual: '21:00' },
];
export const slotLabel = (value) => SLOTS.find((slot) => slot.value === value)?.label ?? '';
/** The slot after this one, or undefined. A meal lies between two neighbouring slots. */
export const nextSlot = (value) => SLOTS[SLOTS.findIndex((slot) => slot.value === value) + 1]?.value;

// The same words as the server uses.
export const dayFullMessage = `You can add only ${MAX_PER_DAY} readings per day.`;
export const slotTakenMessage = (slot) => `You already have ${slot === 'morning' ? 'a' : 'an'} ${slotLabel(slot)} reading for this date.`;

export const STATUSES = ['low', 'inRange', 'high'];
export const STATUS_LABELS = { low: 'Low', inRange: 'In range', high: 'High' };
export function statusOf(value, { low, high }) {
  if (value < low) return 'low';
  return value > high ? 'high' : 'inRange';
}

/** Text for a value in the patient's unit: "131.4" in mg/dL, "7.3" in mmol/L. */
export const fromMgdl = (value, unit) => (unit === 'mmol/L' ? (value / MGDL_PER_MMOL).toFixed(1) : String(value));
export const mmolToMgdl = (value) => value * MGDL_PER_MMOL;

/**
 * Reads typed text as whole mg/dL, or NaN. `original` is the stored value being edited: one
 * mmol/L step covers two mg/dL values, so unchanged text must give back exactly what was stored.
 */
export function toMgdl(text, unit, original) {
  const clean = text.trim().replace(',', '.');
  if (original !== undefined && clean === fromMgdl(original, unit)) return original;
  if (unit === 'mmol/L') return /^\d+(\.\d)?$/.test(clean) ? Math.round(mmolToMgdl(Number(clean))) : NaN;
  return /^\d+$/.test(clean) ? Number(clean) : NaN;
}

/**
 * Checks the form before sending. `others` are that day's other readings, as far as they are known.
 * The server repeats every check and has the final say.
 */
export function validateReading({ value, date, time, slot, notes }, now, unit, { original, others = [] } = {}) {
  const errors = {};
  const mgdl = toMgdl(value, unit, original);
  if (!value.trim()) errors.value = 'Please enter a glucose value.';
  else if (!(mgdl >= GLUCOSE_MIN && mgdl <= GLUCOSE_MAX)) {
    errors.value = `Value must be between ${fromMgdl(GLUCOSE_MIN, unit)} and ${fromMgdl(GLUCOSE_MAX, unit)} ${unit.replace('dL', 'dl')}.`;
  }
  if (!slot) errors.slot = 'Choose when the reading was taken.';
  if (!date) errors.date = 'Enter a date.';
  else if (date > now.date) errors.date = 'Date cannot be in the future.';
  else if (others.length >= MAX_PER_DAY) errors.date = dayFullMessage;
  else if (others.some((reading) => reading.slot === slot)) errors.slot = slotTakenMessage(slot);
  if (!time) errors.time = 'Enter a time.';
  else if (date === now.date && time > now.time) errors.time = 'Time cannot be in the future.';
  if (notes.length > 500) errors.notes = 'Use 500 characters or fewer.';
  return errors;
}
