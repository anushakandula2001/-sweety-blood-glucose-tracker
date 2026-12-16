/** The four moments of a day at which a reading can be taken, in order. Each holds one reading. */
export const SLOTS = ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'];
export const MAX_READINGS_PER_DAY = SLOTS.length;

export const SLOT_NAMES = {
  morning: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
};

/** Used when a reading for a past day arrives without a time. */
export const USUAL_TIMES = { morning: '07:00', after_breakfast: '10:00', after_lunch: '15:00', after_dinner: '21:00' };

export const slotTakenMessage = (slot) => `You already have ${slot === 'morning' ? 'a' : 'an'} ${SLOT_NAMES[slot]} reading for this date.`;
export const dayFullMessage = `You can add only ${MAX_READINGS_PER_DAY} readings per day.`;

/** The slot after this one, or undefined. A meal lies between two neighbouring slots. */
export const nextSlot = (slot) => SLOTS[SLOTS.indexOf(slot) + 1];
