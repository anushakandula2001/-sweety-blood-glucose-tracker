import { useGlucose } from '../hooks/useGlucose.js';

const signed = (value, show) => (value === 0 ? '0' : `${value > 0 ? '+' : '−'}${show(Math.abs(value))}`);

/**
 * How far glucose moved, for each side of an experiment, on one shared scale. Every try is a
 * dot and the average a bar from the "no change" line; the same numbers stand beside it.
 */
export function TrialResults({ experiment }) {
  const { show, unit } = useGlucose();
  const { conditionA, conditionB, trials = [], a, b } = experiment;
  const sides = [{ key: 'a', name: conditionA, result: a }, ...(b ? [{ key: 'b', name: conditionB, result: b }] : [])];
  const done = sides.filter(({ result }) => result.count > 0);
  if (done.length === 0) return null;
  const from = Math.min(0, ...done.map(({ result }) => result.minimum)) - 6;
  const to = Math.max(60, ...done.map(({ result }) => result.maximum)) + 6;
  const position = (value) => ((value - from) / (to - from)) * 100;

  return (
    <>
      <ul className="moments">
        {done.map(({ key, name, result }) => (
          <li key={key}>
            <strong className="wrap">{name}</strong>
            <span className="moment-value">
              {signed(result.average, show)} <span className="unit">{unit} average</span>
            </span>
            <span className="moment-track" aria-hidden="true">
              <span className="trial-zero" style={{ left: `${position(0)}%` }} />
              <span
                className="moment-span"
                style={{ left: `${position(Math.min(0, result.average))}%`, right: `${100 - position(Math.max(0, result.average))}%` }}
              />
              {trials
                .filter((trial) => trial.condition === key && trial.state === 'complete')
                .map((trial) => (
                  <span key={trial.id} className="moment-dot" style={{ left: `${position(trial.rise)}%` }} />
                ))}
            </span>
            <span className="muted">
              {result.count === 1 ? '1 try' : `${result.count} tries, ${signed(result.minimum, show)} to ${signed(result.maximum, show)}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="field-hint">The change from before the meal to about two hours later.</p>
    </>
  );
}
