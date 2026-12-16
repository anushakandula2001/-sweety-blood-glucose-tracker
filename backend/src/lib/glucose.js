export const MGDL_PER_MMOL = 18.018;

/** Where a value sits against a patient's target range; both ends of the range are in range. */
export function statusOf(value, { targetLow, targetHigh }) {
  if (value < targetLow) return 'low';
  return value > targetHigh ? 'high' : 'inRange';
}
