import { Activity, ArrowDown, ArrowUp, Droplet } from 'lucide-react';
import { useGlucose } from '../hooks/useGlucose.js';
import { STATUS_LABELS, STATUSES } from '../lib/glucose.js';
import { StatusIcon } from './Status.jsx';

const Stat = ({ icon: Icon, label, value, unit }) => (
  <div className="stat">
    <dt>
      <Icon aria-hidden="true" />
      {label}
    </dt>
    <dd>
      {value} {unit && <span className="unit">{unit}</span>}
    </dd>
  </div>
);

const share = (part, all) => (part > 0 && part / all < 0.01 ? '<1%' : `${Math.round((part / all) * 100)}%`);

/** How the readings divide into low, in range and high. `bar` is off where a ring already shows it. */
export function RangeSplit({ summary, bar = true }) {
  const { targetText, low, high, show } = useGlucose();
  const ranges = { low: `below ${show(low)}`, inRange: targetText, high: `above ${show(high)}` };
  return (
    <div className="split">
      {bar && (
        <div className="split-bar" aria-hidden="true">
          {STATUSES.map(
            (status) =>
              summary[status] > 0 && <span key={status} className={`split-part status-${status}`} style={{ flexGrow: summary[status] }} />,
          )}
        </div>
      )}
      <ul className="split-legend">
        {STATUSES.map((status) => (
          <li key={status}>
            <StatusIcon status={status} />
            {STATUS_LABELS[status]} <span className="muted">({ranges[status]})</span>{' '}
            <span className="split-figures">
              <span className="split-share">{share(summary[status], summary.count)}</span>{' '}
              <strong>
                {summary[status]} of {summary.count}
              </strong>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The headline figures of a report. Needs at least one reading. */
export function Summary({ summary }) {
  const { show, unit } = useGlucose();
  return (
    <div className="summary">
      <dl className="stats">
        <Stat icon={Activity} label="Average" value={show(summary.average)} unit={unit} />
        <Stat icon={ArrowDown} label="Lowest" value={show(summary.minimum)} unit={unit} />
        <Stat icon={ArrowUp} label="Highest" value={show(summary.maximum)} unit={unit} />
        <Stat icon={Droplet} label="Readings" value={summary.count} />
      </dl>
      <RangeSplit summary={summary} />
    </div>
  );
}
