import { z } from 'zod';
import { addDays, isValidTimeZone } from './dates.js';
import { passwordFits } from './password.js';
import { SLOTS } from './slots.js';

export const TAGS = ['active', 'large_meal', 'sweet_food', 'poor_sleep', 'stress', 'unwell'];
export const GLUCOSE_MIN = 40;
export const GLUCOSE_MAX = 600;

// PostgreSQL text cannot hold NUL.
const hasNoNul = (value) => !value.includes('\0');

const fullName = z
  .string({ error: 'Enter your name.' })
  .trim()
  .min(1, 'Enter your name.')
  .max(100, 'Use 100 characters or fewer.')
  .refine(hasNoNul, 'The name contains an unsupported character.');
const email = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase()
  .max(254, 'This email address is too long.')
  .pipe(z.email('Enter a valid email address.'));
const newPassword = z
  .string({ error: 'Enter a password.' })
  .min(10, 'Use at least 10 characters.')
  .refine(passwordFits, 'Use 72 characters or fewer.');
const existingPassword = z
  .string({ error: 'Enter your password.' })
  .min(1, 'Enter your password.')
  .max(128, 'Use 128 characters or fewer.');
const timezone = z.string({ error: 'Choose a time zone.' }).max(64).refine(isValidTimeZone, 'Choose a valid time zone.');
const date = z.iso
  .date('Enter a valid date (YYYY-MM-DD).')
  .refine((value) => value >= '2000-01-01', 'Enter a date from 2000 onwards.');

const role = z.enum(['patient', 'doctor'], { error: 'Choose patient or doctor.' });
export const registerBody = z.strictObject({ fullName, email, password: newPassword, timezone, role: role.default('patient') });
export const loginBody = z.strictObject({ email, password: existingPassword });
export const profileBody = z.strictObject({ fullName, timezone });
export const changePasswordBody = z.strictObject({ currentPassword: existingPassword, newPassword });
export const doctorBody = z.strictObject({ email });
export const deleteAccountBody = z.strictObject({ password: existingPassword });

const time = z.string({ error: 'Enter a time.' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid time (HH:MM).');
const slot = z.enum(SLOTS, { error: 'Choose when the reading was taken.' });

const target = (min, max) => {
  const message = `Enter a target from ${min} to ${max} mg/dL.`;
  return z.number({ error: message }).int(message).min(min, message).max(max, message);
};
export const preferencesBody = z
  .strictObject({
    unit: z.enum(['mg/dL', 'mmol/L'], { error: 'Choose a unit.' }),
    targetLow: target(50, 130),
    targetHigh: target(100, 300),
    plan: z
      .array(z.strictObject({ time, slot }))
      .max(4, 'Plan up to four checks a day.')
      .refine((checks) => new Set(checks.map((check) => check.time)).size === checks.length, 'Each check needs its own time.')
      .refine((checks) => new Set(checks.map((check) => check.slot)).size === checks.length, 'Plan one check for each time of the day.')
      .transform((checks) => checks.toSorted((a, b) => a.time.localeCompare(b.time))),
  })
  .refine(({ targetLow, targetHigh }) => targetLow < targetHigh, {
    path: ['targetHigh'],
    message: 'The top of the range must be above the bottom.',
  });

const range = `Value must be between ${GLUCOSE_MIN} and ${GLUCOSE_MAX} mg/dl.`;
export const readingBody = z.strictObject({
  value: z.number({ error: ({ input }) => (input == null ? 'Please enter a glucose value.' : range) }).int(range).min(GLUCOSE_MIN, range).max(GLUCOSE_MAX, range),
  date,
  slot,
  time: time.optional(), // without it: now for today, the slot's usual time for a past day
  notes: z
    .string()
    .trim()
    .max(500, 'Use 500 characters or fewer.')
    .refine(hasNoNul, 'Notes contain an unsupported character.')
    .nullish()
    .transform((value) => value || null),
  tags: z
    .array(z.enum(TAGS, { error: 'Choose from the list.' }))
    .max(TAGS.length)
    .default([])
    .transform((tags) => TAGS.filter((tag) => tags.includes(tag))), // no repeats, always in the same order
});
export const newReadingBody = readingBody.extend({ clientId: z.uuid().optional() });

const inOrder = ({ from, to }) => !from || !to || from <= to;
const orderError = { path: ['to'], message: 'The end date must not be before the start date.' };

export const idParams = z.object({ id: z.uuid('Invalid id.') });
export const readingsQuery = z
  .strictObject({
    from: date.optional(),
    to: date.optional(),
    slot: slot.optional(),
    status: z.enum(['low', 'inRange', 'high']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(inOrder, orderError);
export const reportQuery = z.strictObject({ date: date.optional() });
export const exportQuery = z.strictObject({ from: date.optional(), to: date.optional() }).refine(inOrder, orderError);
export const rangeQuery = z
  .strictObject({ from: date, to: date })
  .refine(inOrder, orderError)
  .refine(({ from, to }) => to <= addDays(from, 366), { path: ['to'], message: 'Choose a period of one year or less.' });
export const insightsQuery = z.strictObject({
  days: z.enum(['7', '14', '30', '90'], { error: 'Choose 7, 14, 30 or 90 days.' }).default('30').transform(Number),
});

const line = (max, message) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Use ${max} characters or fewer.`).refine(hasNoNul, message);

export const experimentBody = z
  .strictObject({
    title: line(100, 'Enter a question.'),
    conditionA: line(60, 'Enter what you want to test.'),
    conditionB: line(60, 'Enter what to compare it with.').nullish().transform((value) => value ?? null),
    tries: z.number().int().min(2).max(5).default(3),
  })
  .refine(({ conditionA, conditionB }) => conditionA.toLowerCase() !== conditionB?.toLowerCase(), {
    path: ['conditionB'],
    message: 'Choose two different things to compare.',
  });
export const finishBody = z.strictObject({ finished: z.boolean() });
export const trialParams = z.object({ id: z.uuid('Invalid id.'), trialId: z.uuid('Invalid id.') });
// A check is either a new reading or one that is already saved.
const check = { reading: newReadingBody.optional(), readingId: z.uuid().optional() };
const oneCheck = ({ reading, readingId }) => Boolean(reading) !== Boolean(readingId);
const oneCheckError = { path: ['reading'], message: 'Send either a new reading or a saved one.' };
export const startTrialBody = z.strictObject({ condition: z.enum(['a', 'b']), ...check }).refine(oneCheck, oneCheckError);
export const finishTrialBody = z.strictObject(check).refine(oneCheck, oneCheckError);

export const medicationBody = z.strictObject({
  name: line(80, 'Enter the name of the medicine.'),
  moment: z.enum(['morning', 'midday', 'evening', 'bedtime'], { error: 'Choose when you take it.' }),
});
export const tickParams = z.object({ id: z.uuid('Invalid id.'), date });
export const tickBody = z.strictObject({ taken: z.boolean() });

export const questionBody = z.strictObject({ text: line(300, 'Enter a question.') });
const visitDays = z.enum(['14', '30', '90'], { error: 'Choose 14, 30 or 90 days.' });
export const visitQuery = z.strictObject({ days: visitDays.default('30').transform(Number) });
export const shareBody = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('doctor'),
    label: line(60, 'Enter who this is for.'),
    days: z.literal([14, 30, 90]),
    expiresInDays: z.literal([1, 7, 30]),
    includeNotes: z.boolean().default(false),
  }),
  z.strictObject({
    kind: z.literal('family'),
    label: line(60, 'Enter who this is for.'),
    expiresInDays: z.literal([7, 30, 90]),
  }),
]);
export const sharedBody = z.strictObject({ token: z.string().min(1).max(100) });
