import { useGlucose } from '../hooks/useGlucose.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { contextLabel } from '../lib/glucose.js';
import { detailsOf } from '../lib/words.js';
import { LongTable } from './LongTable.jsx';
import { StatusTag } from './Status.jsx';

/** The plain table used in reports and on paper. */
export function ReadingsTable({ readings, caption }) {
  const { show, unit, statusOf } = useGlucose();
  return (
    <LongTable count={readings.length} label="readings">
    <div className="table-wrap" tabIndex={0} role="region" aria-label={caption}>
      <table>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Time</th>
            <th scope="col">{unit}</th>
            <th scope="col">Status</th>
            <th scope="col">Taken</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {readings.map((reading) => (
            <tr key={reading.id}>
              <td className="nowrap">{formatDate(reading.date)}</td>
              <td className="nowrap">{formatTime(reading.time)}</td>
              <td className="cell-value">{show(reading.value)}</td>
              <td>
                <StatusTag status={statusOf(reading.value)} />
              </td>
              <td className="nowrap">{contextLabel(reading.context)}</td>
              <td className="cell-notes">{detailsOf(reading)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </LongTable>
  );
}
