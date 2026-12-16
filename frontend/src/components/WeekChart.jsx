import { Link } from 'react-router';
import { useGlucose } from '../hooks/useGlucose.js';
import { addDays, formatDate } from '../lib/dates.js';

/** Seven columns, one for each day: lowest to highest against the target, and the average as a number. Each opens its day. */
export function WeekChart({ from, days }) {
  const { low, high, show, unit } = useGlucose();
  const bottom = Math.min(50, ...days.map((day) => day.minimum - 10));
  const top = Math.max(high + 40, ...days.map((day) => day.maximum + 10));
  const height = (value) => ((value - bottom) / (top - bottom)) * 100;
  const zones = { '--low-end': `${height(low)}%`, '--high-start': `${height(high)}%` };
  return (
    <div className="week-chart">
      <ol style={zones}>
        {Array.from({ length: 7 }, (_, index) => {
          const date = addDays(from, index);
          const day = days.find((item) => item.date === date);
          const name = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
          const figures = day ? `average ${show(day.average)} ${unit}, lowest ${show(day.minimum)}, highest ${show(day.maximum)}` : 'no readings';
          return (
            <li key={date}>
              <Link to={`/history?day=${date}`} title={`${name}: ${figures}`}>
                <span className="visually-hidden">
                  {name}: {figures}
                </span>
                <span className="week-plot">
                  {/* Half the bar's width is added at both ends, so that a single reading is a dot. */}
                  {day && (
                    <span
                      className="week-span"
                      style={{ clipPath: `inset(calc(${100 - height(day.maximum)}% - 5px) 0 calc(${height(day.minimum)}% - 5px) round 5px)` }}
                    />
                  )}
                </span>
                <strong aria-hidden="true">{day ? show(Math.round(day.average)) : '–'}</strong>
                <span aria-hidden="true">{formatDate(date, { weekday: 'short' })}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      <p className="field-hint">Lowest to highest, average below.</p>
    </div>
  );
}
