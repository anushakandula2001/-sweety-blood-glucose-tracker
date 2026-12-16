import { CalendarPlus, Pencil } from 'lucide-react';
import { useEditor } from '../context/editor.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { contextLabel, MAX_PER_DAY } from '../lib/glucose.js';
import { DayDrops } from './DayDrops.jsx';
import { Dialog } from './Dialog.jsx';
import { StatusTag } from './Status.jsx';

/** Instead of an empty form that could not be saved: the day's four readings and what can still be done. */
export function DayComplete({ date, isToday, readings, onOtherDay, onClose }) {
  const { edit, editWaiting } = useEditor();
  const { show, unit, statusOf } = useGlucose();
  const day = isToday ? 'Today' : formatDate(date, { day: 'numeric', month: 'long' });
  return (
    <Dialog
      title={`${day} is complete`}
      note={
        <>
          <DayDrops count={MAX_PER_DAY} /> All {MAX_PER_DAY} readings are recorded
        </>
      }
      onClose={onClose}
    >
      <ul className="rows complete-list">
        {readings.map((reading) => (
          <li key={reading.id}>
            <p>
              <strong>{show(reading.value)}</strong> <span className="unit">{unit}</span>
              <span className="field-hint">
                {formatTime(reading.time)}, {contextLabel(reading.context).toLowerCase()}
              </span>
            </p>
            <StatusTag status={statusOf(reading.value)} />
            <button
              type="button"
              className="icon-button"
              aria-label={`Edit the ${formatTime(reading.time)} reading`}
              onClick={() => (reading.waiting ? editWaiting(reading.waiting) : edit(reading))}
            >
              <Pencil aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <p className="lesson lesson-plain">
        Sweety keeps {MAX_PER_DAY} readings a day. If you feel unwell, still check, and follow your care team’s plan. You can write the new number in the
        note of a reading above.
      </p>
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" onClick={onOtherDay}>
          <CalendarPlus aria-hidden="true" />
          Add to another day
        </button>
        <button type="button" className="button" onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    </Dialog>
  );
}
