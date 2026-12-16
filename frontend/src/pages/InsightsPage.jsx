import { Activity, CalendarCheck, CalendarRange, CircleCheck, Clock, Footprints, Lightbulb, Target, TestTube, TrendingDown, TrendingUp, Utensils } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { ContextLabel } from '../components/ContextLabel.jsx';
import { GlucoseChart } from '../components/GlucoseChart.jsx';
import { ListenButton } from '../components/ListenButton.jsx';
import { Loadable } from '../components/Loadable.jsx';
import { RangeRing } from '../components/RangeRing.jsx';
import { Segments } from '../components/Segments.jsx';
import { RangeSplit } from '../components/Summary.jsx';
import { useApi } from '../hooks/useApi.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { useNow } from '../hooks/useNow.js';
import { habitText, patternText } from '../lib/words.js';

const PERIODS = ['7', '14', '30', '90'];
const percent = ({ inRange, count }) => Math.round((inRange / count) * 100);

const PATTERN_ICONS = { repeated_low: TrendingDown, often_high: TrendingUp, meal_rise: Utensils, mostly_in_range: CircleCheck };

/** Everything that stands out, as sentences with an icon. */
function findingsOf({ patterns, habits }, glucose) {
  return [
    ...patterns.map((pattern) => ({
      icon: PATTERN_ICONS[pattern.type],
      text: patternText(pattern, glucose) + (pattern.type === 'repeated_low' ? ' Worth raising with your care team.' : ''),
    })),
    ...habits.map((habit) => ({ icon: Footprints, text: habitText(habit, glucose) })),
  ];
}

function Change({ now, before, text, same }) {
  if (before === null) return <p className="muted">No earlier readings to compare with</p>;
  const difference = now - before;
  return <p className="muted">{Number(text(Math.abs(difference))) === 0 ? same : `${text(Math.abs(difference))} ${difference < 0 ? 'lower' : 'higher'} than the period before`}</p>;
}

function Moments({ byContext }) {
  const { show, unit, low, high, targetText } = useGlucose();
  const from = Math.min(50, ...byContext.map((entry) => entry.minimum));
  const to = Math.max(high + 30, ...byContext.map((entry) => entry.maximum));
  const position = (value) => ((value - from) / (to - from)) * 100;
  const band = { left: `${position(low)}%`, width: `${position(high) - position(low)}%` };
  return (
    <section className="card" aria-labelledby="moments-heading">
      <h2 id="moments-heading"><Clock aria-hidden="true" />By moment of the day</h2>
      <ul className="moments moments-row">
        {byContext.map((entry) => (
          <li key={entry.context}>
            <ContextLabel context={entry.context} />
            <span className="moment-value">
              {show(entry.average)} <span className="unit">average</span>
            </span>
            <span className="moment-track" aria-hidden="true">
              <span className="moment-target" style={band} />
              <span className="moment-span" style={{ left: `${position(entry.minimum)}%`, right: `${100 - position(entry.maximum)}%` }} />
              <span className="moment-dot" style={{ left: `${position(entry.average)}%` }} />
            </span>
            <span className="muted">
              {entry.count === 1 ? '1 reading' : `${entry.count} readings, ${show(entry.minimum)} to ${show(entry.maximum)}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="field-hint">
        The dot is the average and the bar runs from lowest to highest. The shaded band is your target, {targetText} {unit}.
      </p>
    </section>
  );
}

function Insights({ insights }) {
  const glucose = useGlucose();
  const { show, unit } = glucose;
  const { summary, previous, byContext, estimatedA1c, streak, days } = insights;
  if (summary.count === 0) {
    return <p className="card empty">No readings in the last {days} days. Insights appear as soon as you record some.</p>;
  }
  const findings = findingsOf(insights, glucose);
  const earlier = previous.summary.count > 0 ? previous.summary : null;
  return (
    <>
      <div className="insight-tiles">
        <section className="card insight-main" aria-labelledby="range-heading">
          <h2 id="range-heading"><Target aria-hidden="true" />In range</h2>
          <RangeRing summary={summary} />
          <Change
            now={percent(summary)}
            before={earlier && percent(earlier)}
            same="Same as the period before"
            text={(difference) => (difference === 1 ? '1 point' : `${difference} points`).replace(/^0 points$/, '0')}
          />
          <RangeSplit summary={summary} bar={false} />
        </section>
        <section className="card" aria-labelledby="average-heading">
          <h2 id="average-heading"><Activity aria-hidden="true" />Average</h2>
          <p className="insight-value">
            {show(summary.average)} <span className="unit">{unit}</span>
          </p>
          <Change
            now={summary.average}
            before={earlier && earlier.average}
            same="Same as the period before"
            text={(difference) => show(Math.round(difference))}
          />
        </section>
        <section className="card" aria-labelledby="a1c-heading">
          <h2 id="a1c-heading"><TestTube aria-hidden="true" />Estimated A1C</h2>
          {estimatedA1c === null ? (
            <p className="muted">Needs at least 30 readings on 14 different days within 90 days.</p>
          ) : (
            <>
              <p className="insight-value">{estimatedA1c.toFixed(1)}%</p>
              <p className="muted">From the last 90 days. A rough guide that can differ from a lab test.</p>
            </>
          )}
        </section>
        <section className="card" aria-labelledby="streak-heading">
          <h2 id="streak-heading"><CalendarCheck aria-hidden="true" />Streak</h2>
          <p className="insight-value">
            {streak} <span className="unit">{streak === 1 ? 'day' : 'days'}</span>
          </p>
          <p className="muted">
            Readings on {summary.daysWithReadings} of the last {days} days
          </p>
        </section>
      </div>

      <div className="insight-details">
        <section className="card" aria-labelledby="trend-heading">
          <h2 id="trend-heading"><CalendarRange aria-hidden="true" />Day by day</h2>
          <GlucoseChart trend report={{ type: 'range', from: insights.from, to: insights.to, days: insights.daily }} />
        </section>
        <section className="card" aria-labelledby="patterns-heading">
          <div className="card-head">
            <h2 id="patterns-heading"><Lightbulb aria-hidden="true" />What stands out</h2>
            {findings.length > 0 && <ListenButton text={findings.map(({ text }) => text).join(' ')} />}
          </div>
          {findings.length === 0 ? (
            <p className="muted">
              Nothing stands out yet. Patterns appear once several readings point the same way. Marking things like “Was active” on your readings helps.
            </p>
          ) : (
            <ul className="patterns">
              {findings.map(({ icon: Icon, text }) => (
                <li key={text}>
                  <Icon aria-hidden="true" />
                  {text}
                </li>
              ))}
            </ul>
          )}
          {insights.habits.length > 0 && (
            <p className="field-hint">These go together in your readings. That alone does not prove one causes the other; an experiment can tell you more.</p>
          )}
        </section>
      </div>
      <Moments byContext={byContext} />
    </>
  );
}

export function InsightsPage() {
  const { date } = useNow();
  const [params] = useSearchParams();
  const days = PERIODS.includes(params.get('days')) ? params.get('days') : '30';
  const source = useApi(`/insights?days=${days}`, date);
  return (
    <>
      <div className="page-head">
        <h1>Insights</h1>
        <Segments
          label="Period"
          current={days}
          options={PERIODS.map((value) => ({ value, label: `${value} days`, to: `/insights?days=${value}` }))}
        />
      </div>
      <Loadable source={source} height={600}>
        {({ insights }) => <Insights insights={insights} />}
      </Loadable>
    </>
  );
}
