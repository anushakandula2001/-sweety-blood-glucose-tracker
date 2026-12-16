import { Clock, NotebookPen, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useAuth } from '../context/auth.js';
import { useApi } from '../hooks/useApi.js';
import { useDay } from '../hooks/useDay.js';
import { useForm } from '../hooks/useForm.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { api } from '../lib/api.js';
import { addDays, formatDate, formatTime, minutesBetween, nowIn } from '../lib/dates.js';
import { loadToday, newId, outbox } from '../lib/device.js';
import { CONTEXTS, GLUCOSE_MAX, GLUCOSE_MIN, MAX_PER_DAY, toMgdl, validateReading } from '../lib/glucose.js';
import { suggestContext } from '../lib/plan.js';
import { Alert } from './Alert.jsx';
import { Choice } from './Choice.jsx';
import { ContextIcon } from './ContextLabel.jsx';
import { DayComplete } from './DayComplete.jsx';
import { DayDrops } from './DayDrops.jsx';
import { Dialog } from './Dialog.jsx';
import { Field } from './Field.jsx';
import { RangeGauge } from './RangeGauge.jsx';
import { ReadingResult } from './ReadingResult.jsx';
import { StatusTag } from './Status.jsx';
import { TagPicker } from './TagPicker.jsx';
import { VoiceButton } from './VoiceButton.jsx';

const CONTEXT_OPTIONS = CONTEXTS.map((context) => ({ ...context, icon: <ContextIcon context={context.value} /> }));

/** Sends a check of an experiment. `check` is { reading } or { readingId }. Resolves to a result. */
async function sendTrialCheck({ experiment, condition, waiting }, check, { show, unit }) {
  if (waiting) {
    const { reading } = await api.put(`/experiments/${experiment.id}/trials/${waiting.id}/after`, check);
    const change = reading.value - waiting.before.value;
    const changeText = change === 0 ? 'no change' : `${change > 0 ? 'up' : 'down'} ${show(Math.abs(change))} ${unit}`;
    const name = waiting.condition === 'b' ? experiment.conditionB : experiment.conditionA;
    return { value: reading.value, message: `${name}: ${changeText} on this try.` };
  }
  const { reading, started } = await api.post(`/experiments/${experiment.id}/trials`, { condition, ...check });
  return {
    value: reading.value,
    message: started
      ? 'Try started. Begin your meal within 10 minutes, then check again 2 hours after this reading. Today shows the time.'
      : `The reading is saved, but this try was not started. Look after your ${reading.value < 70 ? 'low' : 'high'} reading first and try another day.`,
  };
}

/** Offers readings from today that fit, for someone who has already logged the check. */
function SavedReadings({ trial, now, onChoose }) {
  const { show, unit } = useGlucose();
  const { data } = useApi('/reports/daily');
  const used = new Set(trial.experiment.trials?.flatMap(({ before, after }) => [before.id, after?.id]));
  const fits = (data?.report.readings ?? []).filter((reading) => {
    if (used.has(reading.id)) return false;
    const gap = trial.waiting ? minutesBetween(trial.waiting.before, reading) : minutesBetween(reading, now);
    return trial.waiting ? gap >= 60 && gap <= 240 : gap >= 0 && gap <= 240;
  });
  if (fits.length === 0) return null;
  return (
    <div className="saved-readings">
      <p className="field-hint">Already recorded it?</p>
      {fits.map((reading) => (
        <button key={reading.id} type="button" className="button button-secondary" onClick={() => onChoose(reading.id)}>
          Use {show(reading.value)} {unit} from {formatTime(reading.time)}
        </button>
      ))}
    </div>
  );
}

/**
 * Adds a reading, edits `reading`, corrects one that only this device has (`waiting`), or
 * records one check of an experiment (`trial`).
 */
export function ReadingDialog({ reading, defaults, waiting, trial, onClose, onSaved }) {
  const { user } = useAuth();
  const glucose = useGlucose();
  const { unit, show, statusOf } = glucose;
  const now = nowIn(user.timezone);
  const known = reading ?? waiting; // the values to start from
  const original = known?.value;
  const [result, setResult] = useState(null);
  const [clientId] = useState(() => waiting?.clientId ?? newId());
  const [showTime, setShowTime] = useState(Boolean(known || defaults?.time));
  const [showNotes, setShowNotes] = useState(Boolean(known?.notes));
  const [otherDay, setOtherDay] = useState(false); // the patient chose to add to a day other than the full one
  const [savedError, setSavedError] = useState(null);

  const [date, setDate] = useState(known ? null : (defaults?.date ?? now.date)); // of a new reading
  const day = useDay(date);
  const full = (day?.length ?? 0) >= MAX_PER_DAY;
  const fullMessage = `You already have ${MAX_PER_DAY} readings for this day.`;

  // At once, so that the form can show its message beside these fields and move there.
  const revealTime = () => flushSync(() => setShowTime(true));

  function finish(next) {
    setResult(next);
    onSaved();
  }

  /** Without a connection the reading waits on this device. Throws the original error if that is impossible. */
  function keepOnDevice(body, error) {
    const others = outbox.list(user.id).map((entry) => entry.body).filter((item) => item.date === body.date && item.clientId !== clientId);
    const sameDay = [...loadToday(user.id, body.date), ...others];
    if (sameDay.length >= MAX_PER_DAY) throw new Error(fullMessage);
    if (!outbox.add(user.id, body)) throw error;
    finish({
      value: body.value,
      kept: true,
      message: trial && 'When you are connected again, open the experiment and choose this reading for your try.',
    });
  }

  const form = useForm({
    initial: known
      ? { ...known, value: show(known.value), notes: known.notes ?? '' }
      : {
          value: '',
          date: now.date,
          time: now.time,
          context: trial ? (trial.waiting ? 'after_meal' : 'before_meal') : suggestContext(defaults?.time ?? now.time, user.plan),
          notes: '',
          tags: [],
          ...defaults,
        },
    validate(values) {
      const errors = validateReading(values, nowIn(user.timezone), unit, original);
      if (full && !errors.date) errors.date = fullMessage;
      if (errors.date || errors.time) revealTime();
      return errors;
    },
    async submit({ value, date: takenOn, time, context, notes, tags }) {
      const body = { value: toMgdl(value, unit, original), date: takenOn, time, context, notes, tags };
      try {
        if (trial) return finish(await sendTrialCheck(trial, { reading: { ...body, clientId } }, glucose));
        const { lesson } = reading ? await api.put(`/readings/${reading.id}`, body) : await api.post('/readings', { ...body, clientId });
        if (waiting) outbox.remove(user.id, clientId);
        return finish({ value: body.value, lesson, count: day && date && day.length + 1, isToday: date === now.date });
      } catch (error) {
        if (error.unreachable && !reading) return keepOnDevice({ ...body, clientId }, error);
        if (error.fields?.date || error.fields?.time) revealTime();
        throw error;
      }
    },
  });

  function changeDate(next) {
    form.setValue('date', next);
    if (!known) setDate(next);
  }

  if (result) return <ReadingResult key="result" result={result} onClose={onClose} />;

  if (full && !trial && !otherDay && form.values.value === '') {
    const chooseOtherDay = () => {
      setOtherDay(true);
      setShowTime(true);
      changeDate(addDays(date, -1));
    };
    return <DayComplete key="complete" date={date} isToday={date === now.date} readings={day} onOtherDay={chooseOtherDay} onClose={onClose} />;
  }

  const typed = toMgdl(form.values.value, unit, original);
  const valid = typed >= GLUCOSE_MIN && typed <= GLUCOSE_MAX;
  const { time } = form.values;
  const isToday = form.values.date === now.date;
  const title = known ? 'Edit reading' : trial ? (trial.waiting ? 'Second check' : 'First check') : 'Add a reading';
  const dayText = isToday ? 'today' : `on ${formatDate(form.values.date, { day: 'numeric', month: 'long' })}`;
  const note = !known && day && (
    <>
      <DayDrops count={day.length} /> {full ? `All ${MAX_PER_DAY} recorded` : `Reading ${day.length + 1} of ${MAX_PER_DAY}`} {dayText}
    </>
  );
  const conditionName = trial && ((trial.waiting?.condition ?? trial.condition) === 'b' ? trial.experiment.conditionB : trial.experiment.conditionA);

  return (
    <Dialog key="form" title={title} note={note} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate>
        {(form.formError ?? savedError) && <Alert>{form.formError ?? savedError}</Alert>}
        {trial && (
          <p>
            <strong>{conditionName}.</strong>{' '}
            {trial.waiting
              ? `You started at ${formatTime(trial.waiting.before.time)} with ${show(trial.waiting.before.value)} ${unit}.`
              : 'Check just before you start eating.'}
          </p>
        )}
        <div className="value-entry">
          <Field
            label={`Number on your meter (${unit})`}
            inputMode={unit === 'mmol/L' ? 'decimal' : 'numeric'}
            autoComplete="off"
            maxLength={5}
            placeholder="–"
            autoFocus
            {...form.field('value')}
          />
          <div className="value-status" aria-live="polite">
            {valid && <StatusTag key={statusOf(typed)} status={statusOf(typed)} />}
          </div>
          <VoiceButton onNumber={(number) => form.setValue('value', number)} />
          <RangeGauge value={valid ? typed : NaN} />
        </div>
        {trial && (
          <SavedReadings
            trial={trial}
            now={now}
            onChoose={(readingId) =>
              sendTrialCheck(trial, { readingId }, glucose).then(finish, (error) => setSavedError(Object.values(error.fields ?? {})[0] ?? error.message))
            }
          />
        )}
        {!trial && (
          <Choice
            label="When was it taken?"
            className="choice-tiles"
            options={CONTEXT_OPTIONS}
            value={form.values.context}
            onChange={(context) => form.setValue('context', context)}
          />
        )}
        {showTime && (
          <div className="field-row">
            <Field label="Date" type="date" max={now.date} {...form.field('date')} onChange={(event) => changeDate(event.target.value)} />
            <Field label="Time" type="time" {...form.field('time')} />
          </div>
        )}
        {full && !form.errors.date && (
          <p className="safety" role="status">
            <TriangleAlert aria-hidden="true" />
            <span>
              {isToday ? 'Today' : formatDate(form.values.date, { day: 'numeric', month: 'long' })} already has {MAX_PER_DAY} readings, the most for one day.
              {trial ? ' Use one you have already recorded, or try another day.' : ' Please choose another day.'}
            </span>
          </p>
        )}
        {!(showTime && showNotes) && (
          <div className="entry-more">
            {!showTime && (
              <p>
                <Clock aria-hidden="true" />
                <span>
                  {isToday ? 'Today' : formatDate(form.values.date)} at {formatTime(time)}
                </span>
                <button type="button" className="button button-quiet" onClick={() => setShowTime(true)}>
                  Change time
                </button>
              </p>
            )}
            {!showNotes && (
              <button type="button" className="button button-quiet" onClick={() => setShowNotes(true)}>
                <NotebookPen aria-hidden="true" />
                Add a note
              </button>
            )}
          </div>
        )}
        <TagPicker value={form.values.tags} onChange={(tags) => form.setValue('tags', tags)} />
        {showNotes && (
          <Field label="Note" as="textarea" autoFocus={!known} rows={2} maxLength={500} placeholder="Food, exercise, how you felt" {...form.field('notes')} />
        )}
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={form.submitting}>
            {form.submitting ? 'Saving…' : 'Save reading'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
