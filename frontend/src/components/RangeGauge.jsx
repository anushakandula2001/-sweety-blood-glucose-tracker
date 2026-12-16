import { useGlucose } from '../hooks/useGlucose.js';

const FROM = 40;
const TO = 300;
const position = (value) => `${((Math.min(TO, Math.max(FROM, value)) - FROM) / (TO - FROM)) * 100}%`;

/** Shows where a value falls against the target range. The status beside it says the same in words. */
export function RangeGauge({ value }) {
  const { low, high, show } = useGlucose();
  const known = Number.isFinite(value);
  return (
    <div className="gauge" aria-hidden="true">
      <div className="gauge-track">
        <span className="gauge-low" style={{ width: position(low) }} />
        <span className="gauge-target" style={{ left: position(low), right: `calc(100% - ${position(high)})` }} />
        <span className="gauge-high" style={{ left: position(high) }} />
        {known && <span className="gauge-marker" style={{ left: position(value) }} />}
      </div>
      <div className="gauge-labels">
        <span style={{ left: position(low) }}>{show(low)}</span>
        <span style={{ left: position(high) }}>{show(high)}</span>
      </div>
    </div>
  );
}
