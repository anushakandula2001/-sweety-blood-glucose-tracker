import { useId, useState } from 'react';
import { useGlucose } from '../hooks/useGlucose.js';
import { useTextScale } from '../hooks/useDeviceSetting.js';
import { useWidth } from '../hooks/useWidth.js';
import { addDays, daysBetween, daysInMonth, formatDate, formatTime, minutesOfDay } from '../lib/dates.js';
import { slotLabel, MAX_PER_DAY, mmolToMgdl } from '../lib/glucose.js';
import { placeLabels } from '../lib/labels.js';
import { PointLabel } from './PointLabel.jsx';

const HEIGHT = 230;

/** One point per reading, with x running from 0 (midnight) to 1 (midnight). */
function describeDay({ readings }, { show, unit, statusOf }) {
  return {
    points: readings.map((reading) => ({
      key: reading.id,
      x: minutesOfDay(reading.time) / 1440,
      low: reading.value,
      high: reading.value,
      middle: reading.value,
      title: formatTime(reading.time),
      text: show(reading.value),
      value: `${show(reading.value)} ${unit}`,
      detail: slotLabel(reading.slot),
      status: statusOf(reading.value),
    })),
    ticks: ['00:00', '06:00', '12:00', '18:00'].map((time) => ({ x: minutesOfDay(time) / 1440, label: formatTime(time) })),
    slots: 24,
    label: 'Readings by time of day',
    caption: 'Each dot is one reading.',
  };
}

/** One point per day from `from` to `to`. Month reports always show the whole month. */
function describePeriod({ type, from, to, days }, { show, unit }, width) {
  const monthly = type === 'month-to-date' || type === 'monthly';
  const slots = monthly ? daysInMonth(from) : daysBetween(from, to) + 1;
  const position = (index) => (index + 0.5) / slots;
  const step = Math.max(1, Math.ceil(slots / (width < 480 ? 3 : 5)));
  return {
    points: days.map((day) => {
      const index = daysBetween(from, day.date);
      return {
        key: day.date,
        index,
        x: position(index),
        low: day.minimum,
        high: day.maximum,
        middle: day.average,
        title: formatDate(day.date),
        value: `Average ${show(day.average)} ${unit}`,
        detail: day.count === 1 ? '1 reading' : `${day.count} readings, ${show(day.minimum)} to ${show(day.maximum)}`,
      };
    }),
    ticks: Array.from({ length: Math.ceil(slots / step) }, (_, i) => ({
      x: position(i * step),
      label: formatDate(addDays(from, i * step), { day: 'numeric', month: 'short' }),
    })),
    slots,
    label: 'Readings by day',
    caption: 'Each dot is a day’s average. The bar behind it runs from that day’s lowest to highest reading, in blue where it was low and amber where it was high.',
  };
}

/** Pieces of the line from day to day. A piece across days without readings is dashed, so that the gap stays visible. */
const linesOf = (points) =>
  points.slice(1).map((point, index) => ({ from: points[index], to: point, gap: point.index > points[index].index + 1 }));

/** Draws a report. Every value here is also available as text outside the chart. */
export function GlucoseChart({ report, trend = false }) {
  const glucose = useGlucose();
  const { low, high, show, unit, targetText } = glucose;
  const [ref, width] = useWidth();
  const scale = useTextScale();
  const oneDay = report.from === report.to;
  const MARGIN = { top: oneDay ? 34 * scale : 14, right: 72 * scale, bottom: 28 * scale, left: 42 * scale };
  const zones = useId();
  const [activeKey, setActiveKey] = useState(null);
  const { points, ticks, slots, label, caption } = oneDay ? describeDay(report, glucose) : describePeriod(report, glucose, width / scale);
  const active = points.findIndex((point) => point.key === activeKey);
  const selected = points[active];

  const bottom = Math.min(low, ...points.map((point) => point.low)) < 55 ? 0 : 40;
  const top = Math.max(250, high + 30, Math.ceil((Math.max(...points.map((point) => point.high)) + 10) / 50) * 50);
  // Round numbers in the patient's own unit.
  const step = unit === 'mmol/L' ? mmolToMgdl(top > 300 ? 8 : 4) : top > 300 ? 100 : 50;
  const levels = [];
  for (let level = Math.ceil(bottom / step) * step; level <= top; level += step) levels.push(level);

  const plotRight = width - MARGIN.right;
  const toX = (x) => MARGIN.left + x * (plotRight - MARGIN.left);
  const toY = (value) => MARGIN.top + ((top - value) / (top - bottom)) * (HEIGHT - MARGIN.top - MARGIN.bottom);
  const slotWidth = (plotRight - MARGIN.left) / slots;
  const barWidth = Math.min(10, Math.max(2, slotWidth * 0.55));
  const radius = oneDay ? 5.5 : Math.min(4.5, Math.max(2, slotWidth * 0.3));
  // Few enough to write each value beside its dot.
  const labelled = oneDay && points.length <= MAX_PER_DAY;
  const placed = labelled
    ? placeLabels(
        points.map((point) => ({ key: point.key, text: point.text, x: toX(point.x), y: toY(point.middle) })),
        { width: 40 * scale, height: 11 * scale, left: MARGIN.left, right: plotRight, floor: HEIGHT - MARGIN.bottom },
      )
    : [];
  // A narrow target would put the two limits' names on top of each other.
  const crowding = Math.max(0, 16 * scale - (toY(low) - toY(high))) / 2;

  function pickNearest(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const across = (point) => toX(point.x) - (event.clientX - box.left);
    // Readings of one day may lie above each other.
    const distance = (point) => Math.hypot(across(point), oneDay ? toY(point.middle) - (event.clientY - box.top) : 0);
    setActiveKey(points.reduce((best, point) => (distance(point) < distance(best) ? point : best)).key);
  }
  function moveWithKeys(event) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setActiveKey(points[Math.min(points.length - 1, Math.max(0, active + move))].key);
  }

  return (
    <figure className="chart">
      <div ref={ref} className="chart-plot">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`${label}. Use the left and right arrow keys to step through the points.`}
          onPointerMove={pickNearest}
          onPointerDown={pickNearest}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setActiveKey(null)}
          onFocus={() => setActiveKey((key) => key ?? points[0].key)}
          onBlur={() => setActiveKey(null)}
          onKeyDown={moveWithKeys}
        >
          <linearGradient id={zones} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={0} y2={HEIGHT}>
            {[
              ['high', 0, toY(high)],
              ['inRange', toY(high), toY(low)],
              ['low', toY(low), HEIGHT],
            ].flatMap(([status, start, end]) => [
              <stop key={`${status} start`} className={`zone-${status}`} offset={start / HEIGHT} />,
              <stop key={`${status} end`} className={`zone-${status}`} offset={end / HEIGHT} />,
            ])}
          </linearGradient>
          <rect className="chart-target" x={MARGIN.left} width={plotRight - MARGIN.left} y={toY(high)} height={toY(low) - toY(high)} />
          {levels.map((level) => (
            <g key={level}>
              <line className="chart-grid" x1={MARGIN.left} x2={plotRight} y1={toY(level)} y2={toY(level)} />
              <text className="chart-text" x={MARGIN.left - 8} y={toY(level)} dy="0.35em" textAnchor="end">
                {unit === 'mmol/L' ? Math.round(level / mmolToMgdl(1)) : level}
              </text>
            </g>
          ))}
          {ticks.map((tick) => (
            <text key={tick.label} className="chart-text" x={toX(tick.x)} y={HEIGHT - 8} textAnchor={tick.x === 0 ? 'start' : 'middle'}>
              {tick.label}
            </text>
          ))}
          {[
            ['High', high, -crowding],
            ['Low', low, crowding],
          ].map(([name, limit, shift]) => (
            <g key={name}>
              <line className="chart-limit" x1={MARGIN.left} x2={plotRight} y1={toY(limit)} y2={toY(limit)} />
              <text className="chart-text" x={plotRight + 8} y={toY(limit) + shift} dy="0.35em">
                {name} {show(limit)}
              </text>
            </g>
          ))}
          {selected && (
            <line className="chart-crosshair" x1={toX(selected.x)} x2={toX(selected.x)} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} />
          )}
          {points.map(
            (point) =>
              point.high > point.low && (
                <line
                  key={point.key}
                  className="chart-span"
                  stroke={`url(#${zones})`}
                  strokeWidth={barWidth}
                  x1={toX(point.x)}
                  x2={toX(point.x)}
                  y1={toY(point.high)}
                  y2={toY(point.low)}
                />
              ),
          )}
          {trend &&
            linesOf(points).map(({ from, to, gap }) => (
              <line key={to.key} className={`chart-line ${gap ? 'chart-line-gap' : ''}`} x1={toX(from.x)} y1={toY(from.middle)} x2={toX(to.x)} y2={toY(to.middle)} />
            ))}
          {points.map((point) => (
            <circle key={point.key} className={`chart-dot ${point.status ? `status-${point.status}` : ''}`} cx={toX(point.x)} cy={toY(point.middle)} r={point === selected ? radius + 2 : radius} />
          ))}
          {placed.map((point) => (
            <PointLabel key={point.key} point={point}>
              {point.text}
            </PointLabel>
          ))}
        </svg>
        {selected && (
          <div
            className="chart-tooltip"
            role="status"
            style={{ left: Math.min(Math.max(toX(selected.x), 100), width - 100), top: Math.max(54, toY(selected.high) - 12) }}
          >
            <strong>{selected.value}</strong>
            <span>{selected.title}</span>
            <span>{selected.detail}</span>
          </div>
        )}
      </div>
      <figcaption>
        {caption} {trend && points.length > 1 && 'The line joins the averages, and is dashed across days without readings. '}The shaded band is the target range, {targetText} {unit}.
      </figcaption>
    </figure>
  );
}
