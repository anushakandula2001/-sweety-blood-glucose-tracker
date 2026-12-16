import { Pencil, Trash2 } from 'lucide-react';
import { useEditor } from '../context/editor.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { detailsOf } from '../lib/words.js';
import { ContextLabel } from './ContextLabel.jsx';
import { StatusTag } from './Status.jsx';

/** Readings of one day, each with edit and delete. */
export function ReadingList({ readings }) {
  const { edit, remove } = useEditor();
  const { show, unit, statusOf } = useGlucose();
  return (
    <ul className="reading-list">
      {readings.map((reading) => {
        const name = `${show(reading.value)} ${unit} on ${formatDate(reading.date)} at ${formatTime(reading.time)}`;
        return (
          <li key={reading.id}>
            <span className="reading-time">{formatTime(reading.time)}</span>
            <span className="reading-value">
              {show(reading.value)} <span className="unit">{unit}</span>
            </span>
            <StatusTag status={statusOf(reading.value)} />
            <ContextLabel context={reading.context} />
            <span className="reading-actions">
              <button type="button" className="icon-button" aria-label={`Edit ${name}`} onClick={() => edit(reading)}>
                <Pencil aria-hidden="true" />
              </button>
              <button type="button" className="icon-button" aria-label={`Delete ${name}`} onClick={() => remove(reading)}>
                <Trash2 aria-hidden="true" />
              </button>
            </span>
            {detailsOf(reading) && <p className="reading-notes">{detailsOf(reading)}</p>}
          </li>
        );
      })}
    </ul>
  );
}
