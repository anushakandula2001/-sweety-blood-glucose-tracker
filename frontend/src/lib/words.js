import { formatTime } from './dates.js';
import { contextLabel } from './glucose.js';

export const MOMENTS = [
  { value: 'morning', label: 'Morning' },
  { value: 'midday', label: 'Midday' },
  { value: 'evening', label: 'Evening' },
  { value: 'bedtime', label: 'Bedtime' },
];
export const momentLabel = (value) => MOMENTS.find((moment) => moment.value === value).label;

// Every sentence that explains readings lives here, so the tone stays the same everywhere:
// short, factual, about the patient's own numbers, and never advice on treatment.

const READING_OF = {
  fasting: ['fasting reading', 'fasting readings'],
  before_meal: ['reading before a meal', 'readings before a meal'],
  after_meal: ['reading after a meal', 'readings after a meal'],
  bedtime: ['bedtime reading', 'bedtime readings'],
  other: ['reading of this kind', 'readings of this kind'],
};
const readingsOf = (context, count = 2) => READING_OF[context][count === 1 ? 0 : 1];
const upDown = (change) => (change > 0 ? 'higher' : 'lower');
// Home meters vary, so smaller changes than this are not worth a claim.
const SMALL = 10;

/** What a saved reading shows. `glucose` comes from useGlucose. */
export function lessonText(lesson, { show, unit }) {
  switch (lesson?.type) {
    case 'meal': {
      const since = `since your check before the meal at ${formatTime(lesson.time)}`;
      if (Math.abs(lesson.change) < SMALL) return `Almost no change ${since}.`;
      return `${lesson.change > 0 ? 'Up' : 'Down'} ${show(Math.abs(lesson.change))} ${unit} ${since}.`;
    }
    case 'usual': {
      const usual = `${show(lesson.usual)} ${unit}`;
      if (Math.abs(lesson.difference) < SMALL) return `Close to your usual ${readingsOf(lesson.context, 1)}, which is ${usual}.`;
      return `${show(Math.abs(lesson.difference))} ${unit} ${upDown(lesson.difference)} than your usual ${readingsOf(lesson.context, 1)}, which is ${usual}.`;
    }
    case 'learning':
      return `${lesson.needed} more ${readingsOf(lesson.context, lesson.needed)} and Sweety can tell you what is usual for you.`;
    default:
      return null;
  }
}

export const TAGS = [
  { value: 'active', label: 'Was active', phrase: 'After being active' },
  { value: 'large_meal', label: 'Large meal', phrase: 'With a large meal' },
  { value: 'sweet_food', label: 'Sweet food', phrase: 'With sweet food' },
  { value: 'poor_sleep', label: 'Slept badly', phrase: 'After a bad night' },
  { value: 'stress', label: 'Stressed', phrase: 'When stressed' },
  { value: 'unwell', label: 'Unwell', phrase: 'When unwell' },
];
const tagOf = (value) => TAGS.find((tag) => tag.value === value);

/** Tags and notes of a reading as one line. */
export const detailsOf = ({ tags = [], notes }) => [tags.map((tag) => tagOf(tag).label).join(', '), notes].filter(Boolean).join('. ');

export const habitText = ({ tag, context, difference, count, others }, { show, unit }) =>
  `${tagOf(tag).phrase}, ${readingsOf(context)} average ${show(Math.abs(difference))} ${unit} ${upDown(difference)} (${count} readings against ${others} others).`;

export function patternText({ type, context, matching, count, difference }, { show, unit }) {
  switch (type) {
    case 'repeated_low':
      return `${contextLabel(context)}: ${matching} of ${count} readings were below target.`;
    case 'often_high':
      return `${contextLabel(context)}: ${matching} of ${count} readings were above target.`;
    case 'meal_rise':
      return `Readings after a meal average ${show(difference)} ${unit} higher than those before a meal.`;
    default:
      return `Most readings, ${matching} of ${count}, were in the target range.`;
  }
}

const rise = (value, { show, unit }) =>
  Math.abs(value) < SMALL ? 'almost no change' : `a ${value > 0 ? 'rise' : 'drop'} of ${show(Math.abs(value))} ${unit}`;

/** The answer an experiment gives, or null while there is none. `full` adds the figures of both sides. */
export function conclusionText({ conditionA, conditionB, a, b, conclusion }, glucose, { full = false } = {}) {
  if (!conclusion) return null;
  if (conclusion.type === 'rise') return `${conditionA}: ${rise(a.average, glucose)} on average, over ${a.count} tries.`;
  const facts = full ? ` “${conditionA}”: ${rise(a.average, glucose)}. “${conditionB}”: ${rise(b.average, glucose)}.` : '';
  if (conclusion.verdict === 'unclear') return `No clear difference so far between “${conditionA}” and “${conditionB}”.${facts}`;
  const [better, other] = conclusion.verdict === 'lower' ? [conditionB, conditionA] : [conditionA, conditionB];
  return `“${better}” ended ${glucose.show(Math.abs(conclusion.difference))} ${glucose.unit} lower than “${other}”.${facts}`;
}

/** Ends the sentence "Your next strip could teach you most …". */
export const gapText = (context) =>
  ({ fasting: 'before breakfast', before_meal: 'before a meal', after_meal: 'two hours after a meal', bedtime: 'at bedtime' })[context];

export function untilText(minutes) {
  if (minutes <= 0) return 'now';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `in ${[hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ')}`;
}
