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
import {
  dayFullMessage, GLUCOSE_MAX, GLUCOSE_MIN, MAX_PER_DAY, nextSlot, slotLabel, SLOTS, slotTakenMessage, toMgdl, validateReading,
} from '../lib/glucose.js';
import { freeMeals, suggestMeal, suggestSlot } from '../lib/plan.js';
import { Alert } from './Alert.jsx';
import { Choice } from './Choice.jsx';
import { SlotIcon } from './SlotLabel.jsx';
import { DayComplete } from './DayComplete.jsx';
import { DayDrops } from './DayDrops.jsx';
import { Dialog } from './Dialog.jsx';
import { Field } from './Field.jsx';
import { RangeGauge } from './RangeGauge.jsx';
import { ReadingResult } from './ReadingResult.jsx';
import { StatusTag } from './Status.jsx';
import { TagPicker } from './TagPicker.jsx';
import { VoiceButton } from './VoiceButton.jsx';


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
  const readings = data?.report.readings ?? [];
  const used = new Set(trial.experiment.trials?.flatMap(({ before, after }) => [before.id, after?.id]));
  const fits = readings.filter((reading) => {
    if (used.has(reading.id)) return false;
    if (trial.waiting) {
      const gap = minutesBetween(trial.waiting.before, reading);
      return reading.slot === nextSlot(trial.waiting.before.slot) && gap >= 60 && gap <= 240;
    }
    const after = nextSlot(reading.slot);
    const gap = minutesBetween(reading, now);
    return after && !readings.some(({ slot }) => slot === after) && gap >= 0 && gap <= 240;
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

  const [date, setDate] = useState(known?.date ?? defaults?.date ?? now.date);
  const day = useDay(date);
  // The other readings of that day: each has taken its slot.
  const others = (day ?? []).filter(({ id }) => id !== reading?.id && id !== waiting?.clientId);
  const full = others.length >= MAX_PER_DAY;

  /** The time and slot as entered, or a sensible suggestion until the patient chooses. */
  function complete(values) {
    const isPast = values.date !== now.date;
    const taken = others.map((item) => item.slot);
    let { slot } = values;
    if (!slot && trial) slot = trial.waiting ? nextSlot(trial.waiting.before.slot) : suggestMeal(now.time, freeMeals(others));
    // On a past day, offer the first slot that is still free.
    else if (!slot) slot = suggestSlot(values.time ?? (isPast ? '00:00' : now.time), isPast ? [] : user.plan, taken);
    const usual = user.plan.find((check) => check.slot === slot)?.time ?? SLOTS.find((item) => item.value === slot)?.usual;
    return { ...values, slot, time: values.time ?? (isPast ? usual : now.time) };
  }

  // At once, so that the form can show its message beside these fields and move there.
  const revealTime = () => flushSync(() => setShowTime(true));

  function finish(next) {
    setResult(next);
    onSaved();
  }

  /** Without a connection the reading waits on this device. Throws the original error if that is impossible. */
  function keepOnDevice(body, error) {
    const unsent = outbox.list(user.id).map((entry) => entry.body).filter((item) => item.date === body.date && item.clientId !== clientId);
    const sameDay = [...loadToday(user.id, body.date), ...unsent];
    if (sameDay.length >= MAX_PER_DAY) throw new Error(dayFullMessage);
    if (sameDay.some((item) => item.slot === body.slot)) throw new Error(slotTakenMessage(body.slot));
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
          time: null, // suggested by complete() until chosen
          slot: null,
          notes: '',
          tags: [],
          ...defaults,
        },
    validate(values) {
      const errors = validateReading(complete(values), nowIn(user.timezone), unit, { original, others });
      if (errors.date || errors.time) revealTime();
      return errors;
    },
    async submit(values) {
      const { value, date: takenOn, time, slot, notes, tags } = complete(values);
      const body = { value: toMgdl(value, unit, original), date: takenOn, time, slot, notes, tags };
      try {
        if (trial) return finish(await sendTrialCheck(trial, { reading: { ...body, clientId } }, glucose));
        const { lesson } = reading ? await api.put(`/readings/${reading.id}`, body) : await api.post('/readings', { ...body, clientId });
        if (waiting) outbox.remove(user.id, clientId);
        return finish({ value: body.value, lesson, count: !known && day && day.length + 1, isToday: date === now.date });
      } catch (error) {
        if (error.unreachable && !reading) return keepOnDevice({ ...body, clientId }, error);
        if (error.fields?.date || error.fields?.time) revealTime();
        throw error;
      }
    },
  });

  function changeDate(next) {
    form.setValue('date', next);
    form.setValue('slot', form.values.slot); // a message about the old date no longer applies
    setDate(next);
  }

  if (result) return <ReadingResult key="result" result={result} onClose={onClose} />;

  if (full && !known && !trial && !otherDay && form.values.value === '') {
    const chooseOtherDay = () => {
      setOtherDay(true);
      setShowTime(true);
      changeDate(addDays(date, -1));
    };
    return <DayComplete key="complete" date={date} isToday={date === now.date} readings={day} onOtherDay={chooseOtherDay} onClose={onClose} />;
  }

  const typed = toMgdl(form.values.value, unit, original);
  const valid = typed >= GLUCOSE_MIN && typed <= GLUCOSE_MAX;
  const { time, slot } = complete(form.values);
  const slotOptions = SLOTS.map(({ value, label }) => ({
    value,
    label,
    icon: <SlotIcon slot={value} />,
    note: others.some((item) => item.slot === value) && 'Recorded',
  }));
  const slotTaken = !full && others.some((item) => item.slot === slot);
  const meals = trial && !trial.waiting ? freeMeals(others) : [];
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
        {meals.length > 0 && (
          <Choice
            label="Which meal?"
            name="slot"
            className="choice-chips"
            options={meals}
            value={slot}
            error={form.errors.slot}
            onChange={(next) => form.setValue('slot', next)}
          />
        )}
        {trial && slot && (
          <p className="field-hint">
            This is today’s “{slotLabel(slot)}” reading.{!trial.waiting && ` The second check will be “${slotLabel(nextSlot(slot))}”.`}
          </p>
        )}
        {!trial && (
          <Choice
            label="When was it taken?"
            name="slot"
            className="choice-tiles"
            options={slotOptions}
            value={slot}
            error={form.errors.slot ?? (slotTaken ? slotTakenMessage(slot) : undefined)}
            onChange={(next) => form.setValue('slot', next)}
          />
        )}
        {showTime && (
          <div className="field-row">
            <Field label="Date" type="date" max={now.date} {...form.field('date')} onChange={(event) => changeDate(event.target.value)} />
            <Field label="Time" type="time" {...form.field('time')} value={time} />
          </div>
        )}
        {trial && !slot && (
          <p className="safety" role="status">
            <TriangleAlert aria-hidden="true" />
            <span>No meal has both its readings free on this day. Use one you have already recorded, or try another day.</span>
          </p>
        )}
        {full && !trial && !form.errors.date && (
          <p className="safety" role="status">
            <TriangleAlert aria-hidden="true" />
            <span>
              {isToday ? 'Today' : formatDate(form.values.date, { day: 'numeric', month: 'long' })} already has {MAX_PER_DAY} readings, the most for one day. Please choose another day.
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
