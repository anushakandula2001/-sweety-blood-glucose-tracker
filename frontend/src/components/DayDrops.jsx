import { MAX_PER_DAY } from '../lib/glucose.js';
import { DROP } from './Brand.jsx';

/** The day's four readings as four drops, filled as they are recorded. The text beside it says the same. */
export function DayDrops({ count }) {
  return (
    <span className="drops" aria-hidden="true">
      {Array.from({ length: MAX_PER_DAY }, (_, index) => (
        <svg key={index} viewBox="2 0 28 33" className={index < count ? 'filled' : undefined}>
          <path d={DROP} />
        </svg>
      ))}
    </span>
  );
}
