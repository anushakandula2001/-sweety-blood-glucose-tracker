import { STATUS_LABELS } from '../lib/glucose.js';

// Each status has its own shape as well as its own colour.
const SHAPES = { low: 'M1 3h10L6 10z', inRange: 'M6 1.500a4.500 4.500 0 1 0 0 9a4.500 4.500 0 1 0 0-9z', high: 'M1 9h10L6 2z' };

export function StatusIcon({ status, size = 11 }) {
  return (
    <svg className={`status-icon status-${status}`} viewBox="0 0 12 12" width={size} height={size} aria-hidden="true">
      <path d={SHAPES[status]} />
    </svg>
  );
}

export function StatusTag({ status }) {
  return (
    <span className={`status-tag status-${status}`}>
      <StatusIcon status={status} />
      {STATUS_LABELS[status]}
    </span>
  );
}
