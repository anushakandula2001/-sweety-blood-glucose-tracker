import { CalendarRange, ChartNoAxesColumn, CircleCheck, Clock, CloudOff, Droplet, Flame, Pencil, Plus } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ContextLabel } from '../components/ContextLabel.jsx';
import { DayDrops } from '../components/DayDrops.jsx';
import { DayRibbon } from '../components/DayRibbon.jsx';
import { Loadable } from '../components/Loadable.jsx';
import { MedicinesToday } from '../components/MedicinesToday.jsx';
import { NextStep } from '../components/NextStep.jsx';
import { RangeRing } from '../components/RangeRing.jsx';
import { StatusTag } from '../components/Status.jsx';
import { Summary } from '../components/Summary.jsx';
import { WeekChart } from '../components/WeekChart.jsx';
import { RefusedReadings } from '../components/WaitingReadings.jsx';
import { useAuth } from '../context/auth.js';
import { useEditor } from '../context/editor.js';
import { useApi } from '../hooks/useApi.js';
import { useOutbox } from '../hooks/useConnection.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { useNow } from '../hooks/useNow.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { loadToday, saveToday } from '../lib/device.js';
import { contextLabel, MAX_PER_DAY } from '../lib/glucose.js';
import { daySlots } from '../lib/plan.js';

function greeting(time) {
  if (time < '04:00') return 'Good evening';
  if (time < '12:00') return 'Good morning';
  return time < '18:00' ? 'Good afternoon' : 'Good evening';
}

function DayPanel({ readings, slots, now }) {
  const { add } = useEditor();
  const { show, unit, low, high, statusOf } = useGlucose();
  const latest = readings.at(-1);
  const planned = slots.filter((slot) => slot.kind === 'planned').map((slot) => slot.check);
  const next = planned.find((check) => check.time >= now.time);
  const full = readings.length >= MAX_PER_DAY;

  return (
    <section className="day" aria-labelledby="day-heading">
      <div className="day-now">
        <h2 id="day-heading"><Droplet aria-hidden="true" />{latest ? 'Latest reading' : 'No readings yet today'}</h2>
        {latest && (
          <>
            <div className="day-figure">
              <p className="day-value">
                {show(latest.value)} <span className="unit">{unit}</span>
              </p>
              <StatusTag status={statusOf(latest.value)} />
            </div>
            <p>
              {contextLabel(latest.context)}, {formatTime(latest.time)}
            </p>
          </>
        )}
        <p className="day-next">
          {full && (
            <>
              <CircleCheck aria-hidden="true" /> All {MAX_PER_DAY} readings recorded today
            </>
          )}
          {!full && next && (
            <>
              <Clock aria-hidden="true" /> Next: {contextLabel(next.context).toLowerCase()}, around {formatTime(next.time)}
            </>
          )}
          {!full && !next && `${readings.length} of ${MAX_PER_DAY} readings recorded today`}
        </p>
        {!full && (
          <button type="button" className="button" onClick={() => add()}>
            <Plus aria-hidden="true" />
            {latest ? 'Add reading' : 'Add your first reading today'}
          </button>
        )}
      </div>
      <DayRibbon readings={readings} planned={planned} now={now.time} low={low} high={high} unit={unit} />
    </section>
  );
}

function Slot({ slot, now }) {
  const { add, edit, editWaiting } = useEditor();
  const { show, unit, statusOf } = useGlucose();

  if (slot.kind === 'reading') {
    const { reading } = slot;
    return (
      <li className="slot">
        <ContextLabel context={reading.context} />
        <button type="button" className="icon-button" aria-label={`Edit the ${formatTime(reading.time)} reading`} onClick={() => (reading.waiting ? editWaiting(reading.waiting) : edit(reading))}>
          <Pencil aria-hidden="true" />
        </button>
        <span className="slot-value">
          {show(reading.value)} <span className="unit">{unit}</span>
        </span>
        <span className="slot-foot">
          <StatusTag status={statusOf(reading.value)} />
          <span className="slot-time">{formatTime(reading.time)}</span>
        </span>
        {reading.waiting && (
          <span className="context-label">
            <CloudOff aria-hidden="true" />
            On this device
          </span>
        )}
      </li>
    );
  }
  if (slot.kind === 'planned') {
    const { time, context } = slot.check;
    return (
      <li className="slot slot-open">
        <button
          type="button"
          // A check planned for earlier was probably taken then; a later one is being taken now.
          onClick={() => add({ context, time: time < now.time ? time : now.time })}
        >
          <ContextLabel context={context} />
          <span className="slot-time">around {formatTime(time)}</span>
          <span className="slot-action">
            <Plus aria-hidden="true" />
            Record
          </span>
        </button>
      </li>
    );
  }
  return (
    <li className="slot slot-open">
      <button type="button" onClick={() => add()}>
        <span className="slot-time">Free</span>
        <span className="slot-action">
          <Plus aria-hidden="true" />
          Record
        </span>
      </button>
    </li>
  );
}

/** Says that the day's limit is reached, and what comes next. */
function DoneForToday({ plan }) {
  const first = plan.toSorted((a, b) => a.time.localeCompare(b.time))[0];
  return (
    <section className="card next-step" aria-labelledby="done-heading">
      <CircleCheck aria-hidden="true" />
      <div>
        <h2 id="done-heading">You are done for today</h2>
        <p>
          {MAX_PER_DAY} of {MAX_PER_DAY} is the most for one day.{' '}
          {first ? `Next: ${contextLabel(first.context).toLowerCase()}, tomorrow around ${formatTime(first.time)}.` : 'You can add readings again tomorrow.'}
        </p>
        <p className="field-hint">If you feel unwell, still check, and follow your care team’s plan.</p>
      </div>
    </section>
  );
}

function WeekCard({ insights }) {
  const { show, unit } = useGlucose();
  const { summary, previous, streak } = insights;
  const difference = summary.count && previous.summary.count ? summary.average - previous.summary.average : null;
  const rounded = difference === null ? null : show(Math.round(Math.abs(difference)));
  return (
    <section className="card week-card" aria-labelledby="week-heading">
      <div className="card-head">
        <h2 id="week-heading"><CalendarRange aria-hidden="true" />Last 7 days</h2>
        <Link to="/insights?days=7">See insights</Link>
      </div>
      {summary.count === 0 ? (
        <p className="muted">Your week appears here after your first reading.</p>
      ) : (
        <div className="week">
          <RangeRing summary={summary} />
          <p>
            <strong>
              {summary.inRange} of {summary.count} readings in range.
            </strong>{' '}
            {rounded !== null &&
              (Number(rounded) === 0
                ? 'Your average is the same as the week before.'
                : `Your average is ${rounded} ${unit} ${difference < 0 ? 'lower' : 'higher'} than the week before.`)}
          </p>
        </div>
      )}
      <WeekChart from={insights.from} days={insights.daily} />
      <p className="streak">
        <Flame aria-hidden="true" />
        {streak > 1 ? `${streak} days in a row with a reading` : 'Record on two days in a row to start a streak'}
      </p>
    </section>
  );
}

/**
 * Today's readings: from the server, or from this device while the server cannot be reached,
 * together with those still waiting to be sent.
 */
function useToday(date) {
  const { user } = useAuth();
  const daily = useApi('/reports/daily', date);
  const report = daily.data?.report;
  useEffect(() => {
    if (report) saveToday(user.id, report.from, report.readings);
  }, [report, user.id]);

  const waiting = useOutbox(user.id)
    .filter(({ body, problem }) => !problem && body.date === date)
    .map(({ body }) => ({ ...body, id: body.clientId, waiting: body }));
  const source = daily.error?.unreachable ? { ...daily, error: null, data: { report: { readings: loadToday(user.id, date) } } } : daily;
  const readingsOf = ({ report: { readings } }) => [...readings, ...waiting].sort((a, b) => a.time.localeCompare(b.time));
  return { source, readingsOf };
}

export function TodayPage() {
  const { user } = useAuth();
  const { add } = useEditor();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    // The "Add a reading" shortcut on the home screen icon.
    if (!params.has('add')) return;
    setParams({}, { replace: true });
    add();
  }, [params, setParams, add]);
  // The date as refresh key loads the new day at midnight.
  const today = useToday(now.date);
  const full = Boolean(today.source.data) && today.readingsOf(today.source.data).length >= MAX_PER_DAY;
  const month = useApi('/reports/month-to-date', now.date);
  const week = useApi('/insights?days=7', now.date);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            {greeting(now.time)}, {user.fullName.split(' ')[0]}
          </h1>
          <p className="muted">{formatDate(now.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
      </div>

      <RefusedReadings />
      <div className="today">
        <div className="today-day">
          <Loadable source={today.source} height={380}>
            {(data) => {
              const readings = today.readingsOf(data);
              const slots = daySlots(readings, user.plan);
              return (
                <div className="card">
                  <DayPanel readings={readings} slots={slots} now={now} />
                  <section aria-labelledby="slots-heading">
                    <h2 id="slots-heading">
                      <DayDrops count={readings.length} />
                      {readings.length} of {MAX_PER_DAY} recorded
                    </h2>
                    <ol className="slots">
                      {slots.map((slot, index) => (
                        <Slot key={slot.reading?.id ?? index} slot={slot} now={now} />
                      ))}
                    </ol>
                  </section>
                </div>
              );
            }}
          </Loadable>
        </div>

        <div className="today-side stack">
          {full && <DoneForToday plan={user.plan} />}
          <NextStep plan={user.plan} />
          <MedicinesToday date={now.date} />
          <Loadable source={week} height={190}>
            {({ insights }) => <WeekCard insights={insights} />}
          </Loadable>
        </div>

        <div className="today-month">
          <Loadable source={month} height={170}>
            {({ report: { summary } }) => (
              <section className="card" aria-labelledby="month-heading">
                <div className="card-head">
                  <h2 id="month-heading">
                    <ChartNoAxesColumn aria-hidden="true" />
                    This month so far
                  </h2>
                  <Link to="/reports?type=month-to-date">See full report</Link>
                </div>
                {summary.count > 0 ? (
                  <Summary summary={summary} />
                ) : (
                  <p className="muted">Your average, lowest and highest readings appear here after your first reading this month.</p>
                )}
              </section>
            )}
          </Loadable>
        </div>
      </div>
    </>
  );
}
