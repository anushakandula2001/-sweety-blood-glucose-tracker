import { Check, CloudOff, Lightbulb, TriangleAlert } from 'lucide-react';
import { DayDrops } from './DayDrops.jsx';
import { useGlucose } from '../hooks/useGlucose.js';
import { LOW, MAX_PER_DAY, VERY_HIGH, VERY_LOW } from '../lib/glucose.js';
import { lessonText } from '../lib/words.js';
import { Dialog } from './Dialog.jsx';
import { ListenButton } from './ListenButton.jsx';
import { StatusTag } from './Status.jsx';

/** For a value that may need action now. Deliberately gives no treatment of its own. */
function Safety({ value }) {
  const { show, unit } = useGlucose();
  const low = value < VERY_LOW;
  return (
    <>
      <div className="safety" role="alert">
        <TriangleAlert aria-hidden="true" />
        <p>
          <strong>
            {show(value)} {unit} is very {low ? 'low' : 'high'}.
          </strong>{' '}
          Follow the plan your care team gave you for {low ? 'low' : 'high'} readings, and check again as it tells you to.
        </p>
      </div>
      <p>
        {low
          ? 'Get emergency help if the person is confused, cannot swallow safely, has a seizure or passes out.'
          : 'Get urgent medical help if there is vomiting, fast breathing, confusion or unusual sleepiness.'}
      </p>
      <p className="muted">
        Sweety holds four readings a day, but do not let that stop you checking. If today is full, write the new value in this reading’s notes.
      </p>
    </>
  );
}

/**
 * Shown after saving: what this strip taught the patient.
 * `result` is { value, lesson?, message?, kept?, count?, isToday? }. `kept` means it waits on this device;
 * `count` is how many readings that day now has.
 */
export function ReadingResult({ result, onClose }) {
  const glucose = useGlucose();
  const { show, unit, statusOf } = glucose;
  const { value, kept, count, isToday } = result;
  const note = count && (
    <>
      <DayDrops count={count} /> {count >= MAX_PER_DAY && isToday ? 'That completes today’s four readings' : `${count} of ${MAX_PER_DAY} recorded ${isToday ? 'today' : 'on that day'}`}
    </>
  );
  const urgent = value < VERY_LOW || value > VERY_HIGH;
  const lesson = result.message || lessonText(result.lesson, glucose);
  const status = { low: 'below your target', inRange: 'in your target range', high: 'above your target' }[statusOf(value)];

  return (
    <Dialog title={kept ? 'Kept on this device' : 'Reading saved'} note={note} onClose={onClose}>
      <div className="result">
        {kept ? <CloudOff aria-hidden="true" /> : <Check aria-hidden="true" />}
        <p className="result-value">
          {show(value)} <span className="unit">{unit}</span>
        </p>
        <StatusTag status={statusOf(value)} />
      </div>
      {urgent && <Safety value={value} />}
      {!urgent && value < LOW && <p className="safety">This is low. Follow the plan your care team gave you for low readings.</p>}
      {kept && <p>You are offline. Sweety will save this reading to your account when you are connected again.</p>}
      {lesson && !(urgent && !result.message) && (
        <p className="lesson">
          <Lightbulb aria-hidden="true" />
          {lesson}
        </p>
      )}
      <div className="dialog-actions">
        {!urgent && <ListenButton text={`${show(value)} ${unit}, ${status}. ${value < LOW ? 'Follow your plan for low readings. ' : ''}${lesson ?? ''}`} />}
        <button type="button" className="button" onClick={onClose} autoFocus>
          {urgent ? 'I understand' : 'Done'}
        </button>
      </div>
    </Dialog>
  );
}
