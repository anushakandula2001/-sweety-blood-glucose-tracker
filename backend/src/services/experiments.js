import { withTransaction } from '../db.js';
import { localDateTime, minutesBetween } from '../lib/dates.js';
import { AppError, invalid, notFound } from '../lib/errors.js';
import { nextSlot, SLOT_NAMES } from '../lib/slots.js';

// Glucose usually peaks one to two hours after eating; the second check is suggested at two hours.
export const DUE_MINUTES = 120;
const MIN_GAP = 60;
const MAX_GAP = 240;
const isRightGap = (minutes) => minutes >= MIN_GAP && minutes <= MAX_GAP;
// A low must be treated and a very high value needs attention, so neither can start a try.
const SAFE_START = { min: 70, max: 250 };
const MIN_COMPLETE = 2;
// Home meters may be off by 15%, so a smaller difference than this proves nothing.
const CLEAR_DIFFERENCE = 20;

const summarizeRises = (trials) => {
  const rises = trials.filter(({ state }) => state === 'complete').map(({ rise }) => rise);
  if (rises.length === 0) return { count: 0, average: null, minimum: null, maximum: null };
  return {
    count: rises.length,
    average: Math.round(rises.reduce((sum, rise) => sum + rise, 0) / rises.length),
    minimum: Math.min(...rises),
    maximum: Math.max(...rises),
  };
};

/** What the tries show so far. Null until each condition has been completed at least twice. */
export function conclude(a, b) {
  if (a.count < MIN_COMPLETE || (b && b.count < MIN_COMPLETE)) return null;
  if (!b) return { type: 'rise', average: a.average };
  const difference = b.average - a.average;
  const overlap = a.minimum <= b.maximum && b.minimum <= a.maximum;
  const clear = Math.abs(difference) >= CLEAR_DIFFERENCE && !overlap;
  return { type: 'comparison', difference, verdict: clear ? (difference < 0 ? 'lower' : 'higher') : 'unclear' };
}

function describeTrial({ id, condition, before, after }, clock) {
  const minutes = after && minutesBetween(before, after);
  let state;
  if (after) state = isRightGap(minutes) ? 'complete' : 'unusable'; // a time was edited later
  else state = minutesBetween(before, clock) > MAX_GAP ? 'missed' : 'waiting';
  return { id, condition, before, after, state, rise: after ? after.value - before.value : null };
}

export function describeExperiment({ trials, ...experiment }, clock) {
  const described = trials.map((trial) => describeTrial(trial, clock));
  const of = (condition) => summarizeRises(described.filter((trial) => trial.condition === condition));
  const a = of('a');
  const b = experiment.conditionB ? of('b') : null;
  const remaining = Math.max(0, experiment.tries - a.count) + (b ? Math.max(0, experiment.tries - b.count) : 0);
  return {
    ...experiment,
    trials: described,
    a,
    b,
    remaining,
    // Taking turns keeps the comparison fair if things change over the weeks.
    nextCondition: b && b.count < a.count ? 'b' : 'a',
    conclusion: conclude(a, b),
  };
}

const reading = (alias) =>
  `json_build_object('id', ${alias}.id, 'date', ${alias}.reading_date, 'time', to_char(${alias}.reading_time, 'HH24:MI'), 'slot', ${alias}.slot, 'value', ${alias}.value_mgdl)`;

export function createExperimentService(pool, now, readings) {
  const clockOf = (user) => localDateTime(user.timezone, now());

  async function list(user, { id, client = pool } = {}) {
    const { rows } = await client.query(
      `SELECT e.id, e.title, e.condition_a AS "conditionA", e.condition_b AS "conditionB", e.tries,
              e.finished_at IS NOT NULL AS finished,
              COALESCE(json_agg(json_build_object(
                'id', t.id, 'condition', t.condition, 'before', ${reading('b')},
                'after', CASE WHEN a.id IS NOT NULL THEN ${reading('a')} END
              ) ORDER BY b.reading_date, b.reading_time) FILTER (WHERE t.id IS NOT NULL), '[]') AS trials
         FROM experiments e
         LEFT JOIN trials t ON t.experiment_id = e.id
         LEFT JOIN readings b ON b.id = t.before_reading_id
         LEFT JOIN readings a ON a.id = t.after_reading_id
        WHERE e.user_id = $1 AND ($2::uuid IS NULL OR e.id = $2)
        GROUP BY e.id ORDER BY e.finished_at IS NOT NULL, e.created_at DESC`,
      [user.id, id ?? null],
    );
    const clock = clockOf(user);
    return rows.map((row) => describeExperiment(row, clock));
  }

  async function get(user, id, client) {
    const [experiment] = await list(user, { id, client });
    if (!experiment) throw notFound('Experiment not found.');
    return experiment;
  }

  /** The reading for one side of a try: saved now, or an earlier one not used in another try. */
  async function resolveReading(client, user, { reading: input, readingId }) {
    if (input) return readings.insert(client, user, input);
    const { rows } = await client.query(
      `SELECT id, reading_date AS date, to_char(reading_time, 'HH24:MI') AS time, slot, value_mgdl AS value
         FROM readings WHERE id = $1 AND user_id = $2
          AND NOT EXISTS (SELECT 1 FROM trials WHERE $1 IN (before_reading_id, after_reading_id))`,
      [readingId, user.id],
    );
    if (!rows[0]) throw notFound('This reading cannot be used. It may already belong to another try.');
    return rows[0];
  }

  return {
    list,
    get,

    async create(user, { title, conditionA, conditionB, tries }) {
      const { rows } = await pool.query(
        `INSERT INTO experiments (user_id, title, condition_a, condition_b, tries) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [user.id, title, conditionA, conditionB, tries],
      );
      return get(user, rows[0].id);
    },

    async setFinished(user, id, finished) {
      await pool.query(
        `UPDATE experiments SET finished_at = CASE WHEN $3 THEN COALESCE(finished_at, now()) END WHERE id = $1 AND user_id = $2`,
        [id, user.id, finished],
      );
      return get(user, id);
    },

    async remove(user, id) {
      const { rowCount } = await pool.query('DELETE FROM experiments WHERE id = $1 AND user_id = $2', [id, user.id]);
      if (!rowCount) throw notFound('Experiment not found.');
    },

    /**
     * Starts a try with its first check. A value that is too low or too high is still saved as a
     * reading, but `started` is false: looking after yourself comes before the experiment.
     */
    async startTrial(user, id, { condition, ...check }) {
      return withTransaction(pool, async (client) => {
        await readings.lockUser(client, user.id);
        const all = await list(user, { client });
        const experiment = all.find((item) => item.id === id);
        if (!experiment) throw notFound('Experiment not found.');
        if (experiment.finished) throw new AppError(409, 'EXPERIMENT_FINISHED', 'This experiment is finished. Reopen it to add a try.');
        if (condition === 'b' && !experiment.conditionB) throw invalid({ condition: 'This experiment has nothing to compare with.' });
        if (all.some((item) => item.trials.some((trial) => trial.state === 'waiting'))) {
          throw new AppError(409, 'TRIAL_WAITING', 'Finish or cancel the try you have already started first.');
        }
        const first = await resolveReading(client, user, check);
        if (minutesBetween(first, clockOf(user)) > MAX_GAP) {
          throw invalid({ time: 'The first check must be from the last 4 hours.' });
        }
        // A try is the two checks around one meal: the slot before it and the slot after it.
        const after = nextSlot(first.slot);
        if (!after) throw invalid({ slot: 'No meal follows an After dinner reading. Start a try before breakfast, lunch or dinner.' });
        // If the second one is already recorded, it has to fit this try.
        const { rows: taken } = await client.query(
          `SELECT reading_date AS date, to_char(reading_time, 'HH24:MI') AS time,
                  EXISTS (SELECT 1 FROM trials WHERE readings.id IN (before_reading_id, after_reading_id)) AS used
             FROM readings WHERE user_id = $1 AND reading_date = $2 AND slot = $3`,
          [user.id, first.date, after],
        );
        if (taken[0] && (taken[0].used || !isRightGap(minutesBetween(first, taken[0])))) {
          const message = `The second check needs the ${SLOT_NAMES[after]} reading, and this day already has one. Try another meal or day.`;
          throw new AppError(409, 'NO_ROOM_FOR_TRIAL', message);
        }
        const started = first.value >= SAFE_START.min && first.value <= SAFE_START.max;
        if (started) {
          await client.query('INSERT INTO trials (experiment_id, condition, before_reading_id) VALUES ($1, $2, $3)', [id, condition, first.id]);
        }
        return { started, reading: first, experiment: await get(user, id, client) };
      });
    },

    async finishTrial(user, id, trialId, check) {
      return withTransaction(pool, async (client) => {
        await readings.lockUser(client, user.id);
        const trial = (await get(user, id, client)).trials.find((item) => item.id === trialId);
        if (!trial) throw notFound('Try not found.');
        if (trial.after) throw new AppError(409, 'TRIAL_COMPLETE', 'This try already has its second check.');
        const second = await resolveReading(client, user, check);
        const expected = nextSlot(trial.before.slot);
        if (expected && second.slot !== expected) throw invalid({ slot: `The second check is your ${SLOT_NAMES[expected]} reading.` });
        const gap = minutesBetween(trial.before, second);
        if (!isRightGap(gap)) {
          throw invalid({ time: `The second check must be 1 to 4 hours after the first one, at ${trial.before.time}.` });
        }
        await client.query('UPDATE trials SET after_reading_id = $2 WHERE id = $1', [trialId, second.id]);
        return { reading: second, experiment: await get(user, id, client) };
      });
    },

    /** Removes the try. Its readings stay in the log. */
    async removeTrial(user, id, trialId) {
      const { rowCount } = await pool.query(
        `DELETE FROM trials t USING experiments e
          WHERE t.id = $1 AND t.experiment_id = $2 AND e.id = t.experiment_id AND e.user_id = $3`,
        [trialId, id, user.id],
      );
      if (!rowCount) throw notFound('Try not found.');
    },
  };
}
