import { STATUSES } from '../lib/glucose.js';

const RADIUS = 42;
const GAP = 1.5; // percent of the circle

/** The share of readings in range as a number inside a ring of low, in range and high. Needs at least one reading. */
export function RangeRing({ summary }) {
  const parts = STATUSES.filter((status) => summary[status] > 0);
  const gap = parts.length > 1 ? GAP : 0;
  const share = (status) => (summary[status] / summary.count) * 100;
  return (
    <div className="ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {parts.map((status, index) => {
          const start = parts.slice(0, index).reduce((sum, item) => sum + share(item), 0);
          return (
            <circle
              key={status}
              className={`ring-part status-${status}`}
              cx={50}
              cy={50}
              r={RADIUS}
              pathLength={100}
              strokeDasharray={`${Math.max(1, share(status) - gap)} 100`}
              strokeDashoffset={-start}
            />
          );
        })}
      </svg>
      <p className="ring-value">{Math.round(share('inRange'))}%</p>
    </div>
  );
}
