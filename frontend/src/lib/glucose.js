// Values are stored and sent in mg/dL. The unit only changes what people see and type.
export const MAX_PER_DAY = 4;
export const GLUCOSE_MIN = 20;
export const GLUCOSE_MAX = 600;
// Beyond these, international guidance asks for prompt action whatever the personal target is.
export const VERY_LOW = 54;
export const LOW = 70;
export const VERY_HIGH = 250;
const MGDL_PER_MMOL = 18.018;

export const CONTEXTS = [
  { value: 'fasting', label: 'Fasting' },
  { value: 'before_meal', label: 'Before a meal' },
  { value: 'after_meal', label: 'After a meal' },
  { value: 'bedtime', label: 'Bedtime' },
  { value: 'other', label: 'Other' },
];
export const contextLabel = (value) => CONTEXTS.find((context) => context.value === value)?.label ?? value;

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

/** Checks the form before sending. The server repeats every check and has the final say. */
export function validateReading({ value, date, time, notes }, now, unit, original) {
  const errors = {};
  const mgdl = toMgdl(value, unit, original);
  if (!(mgdl >= GLUCOSE_MIN && mgdl <= GLUCOSE_MAX)) {
    const kind = unit === 'mmol/L' ? 'number with up to one decimal' : 'whole number';
    errors.value = `Enter a ${kind} from ${fromMgdl(GLUCOSE_MIN, unit)} to ${fromMgdl(GLUCOSE_MAX, unit)} ${unit}.`;
  }
  if (!date) errors.date = 'Enter a date.';
  else if (date > now.date) errors.date = 'The date cannot be in the future.';
  if (!time) errors.time = 'Enter a time.';
  else if (date === now.date && time > now.time) errors.time = 'The time cannot be in the future.';
  if (notes.length > 500) errors.notes = 'Use 500 characters or fewer.';
  return errors;
}
