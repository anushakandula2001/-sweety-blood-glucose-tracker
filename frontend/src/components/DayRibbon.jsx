import { useTextScale } from '../hooks/useDeviceSetting.js';
import { useWidth } from '../hooks/useWidth.js';
import { formatTime, minutesOfDay } from '../lib/dates.js';
import { placeLabels } from '../lib/labels.js';
import { contextLabel, fromMgdl, STATUS_LABELS, statusOf } from '../lib/glucose.js';
import { PointLabel } from './PointLabel.jsx';

/**
 * A whole day from midnight to midnight: the target range as a band, each reading where it
 * fell, and planned checks waiting along the bottom. The same facts are in text beside it.
 */
export function DayRibbon({ readings, planned = [], now, low, high, unit }) {
  const [ref, width] = useWidth();
  const scale = useTextScale();
  const HEIGHT = 184 * scale;
  const MARGIN = { top: 28 * scale, right: 18, bottom: 30 * scale, left: 18 };
  const values = readings.map((reading) => reading.value);
  const bottom = Math.min(45, ...values.map((value) => value - 10));
  // Space above the highest reading for its label.
  const top = Math.max(240, ...values.map((value) => value + (value - bottom) / 4));
  const baseline = HEIGHT - MARGIN.bottom;
  const toX = (time) => MARGIN.left + (minutesOfDay(time) / 1440) * (width - MARGIN.left - MARGIN.right);
  const toY = (value) => MARGIN.top + ((top - value) / (top - bottom)) * (baseline - 12 - MARGIN.top);

  const nowIsEarly = now < '12:00';
  const points = placeLabels(
    readings.map((reading) => ({ key: reading.id, value: reading.value, x: toX(reading.time), y: toY(reading.value) })),
    { width: 40 * scale, height: 11 * scale, left: 0, right: width, floor: baseline - 2 },
  );
  const description = readings.length
    ? readings
        .map((reading) => `${formatTime(reading.time)}: ${fromMgdl(reading.value, unit)} ${unit}, ${STATUS_LABELS[statusOf(reading.value, { low, high })]}`)
        .join('; ')
    : 'No readings yet';

  return (
    <div ref={ref} className="ribbon">
      <svg width={width} height={HEIGHT} role="img" aria-label={`The day so far. ${description}.`}>
        <rect className="ribbon-target" x={0} width={width} y={toY(high)} height={toY(low) - toY(high)} rx={10} />
        {/* On the line above the plot, on the side away from "Now", so that it never covers a reading. */}
        <text className="ribbon-text" x={nowIsEarly ? width - 4 : 4} y={14 * scale} textAnchor={nowIsEarly ? 'end' : 'start'}>
          Target {fromMgdl(low, unit)}–{fromMgdl(high, unit)}
        </text>
        <line className="ribbon-axis" x1={MARGIN.left} x2={width - MARGIN.right} y1={baseline} y2={baseline} />
        {['06:00', '12:00', '18:00'].map((time) => (
          <g key={time}>
            <line className="ribbon-axis" x1={toX(time)} x2={toX(time)} y1={baseline} y2={baseline + 5} />
            <text className="ribbon-text" x={toX(time)} y={HEIGHT - 10} textAnchor="middle">
              {formatTime(time)}
            </text>
          </g>
        ))}
        {now && (
          <g>
            <line className="ribbon-now" x1={toX(now)} x2={toX(now)} y1={MARGIN.top - 10} y2={baseline} />
            <text className="ribbon-text" x={Math.min(Math.max(toX(now), 18 * scale), width - 18 * scale)} y={14 * scale} textAnchor="middle">
              Now
            </text>
          </g>
        )}
        <polyline className="ribbon-line" points={points.map(({ x, y }) => `${x},${y}`).join(' ')} />
        {planned.map((check) => (
          <circle key={check.time} className="ribbon-planned" cx={toX(check.time)} cy={baseline} r={5}>
            <title>{`Planned for ${formatTime(check.time)}: ${contextLabel(check.context)}`}</title>
          </circle>
        ))}
        {points.map((point) => (
          <circle key={point.key} className={`ribbon-dot status-${statusOf(point.value, { low, high })}`} cx={point.x} cy={point.y} r={5.5} />
        ))}
        {points.map((point) => (
          <PointLabel key={point.key} point={point}>
            {fromMgdl(point.value, unit)}
          </PointLabel>
        ))}
      </svg>
    </div>
  );
}
