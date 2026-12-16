import { CalendarCheck, CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, Download, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Field } from '../components/Field.jsx';
import { Loadable } from '../components/Loadable.jsx';
import { ReadingList } from '../components/ReadingList.jsx';
import { Segments } from '../components/Segments.jsx';
import { StatusIcon } from '../components/Status.jsx';
import { Summary } from '../components/Summary.jsx';
import { useEditor } from '../context/editor.js';
import { useApi } from '../hooks/useApi.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { useNow } from '../hooks/useNow.js';
import { addDays, daysInMonth, formatDate, formatDay, shiftMonth } from '../lib/dates.js';
import { CONTEXTS, MAX_PER_DAY, STATUS_LABELS, STATUSES } from '../lib/glucose.js';

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(Date.parse(value));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Search parameters as state. Empty values are left out of the address. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  function change(changes) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    setParams(next, { replace: true });
  }
  return [params, change];
}

function MonthGrid({ month, days, selected, today, onSelect }) {
  const { statusOf } = useGlucose();
  const length = daysInMonth(month);
  const offset = (new Date(`${month}T00:00:00Z`).getUTCDay() + 6) % 7; // weeks start on Monday
  const byDate = Map.groupBy(days, (reading) => reading.date);
  const weekdays = Array.from({ length: 7 }, (_, index) => addDays('2024-01-01', index)); // a Monday

  return (
    <div className="calendar">
      <div className="calendar-week" aria-hidden="true">
        {weekdays.map((day) => (
          <span key={day}>{formatDate(day, { weekday: 'short' })}</span>
        ))}
      </div>
      <ol className="calendar-days">
        {Array.from({ length }, (_, index) => {
          const date = addDays(month, index);
          const statuses = (byDate.get(date) ?? []).map((reading) => statusOf(reading.value));
          const outside = STATUSES.filter((status) => status !== 'inRange')
            .map((status) => [status, statuses.filter((item) => item === status).length])
            .filter(([, count]) => count > 0)
            .map(([status, count]) => `${count} ${STATUS_LABELS[status].toLowerCase()}`);
          const name = [formatDate(date, { day: 'numeric', month: 'long' }), plural(statuses.length, 'reading'), ...outside].join(', ');
          return (
            <li key={date} style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}>
              <button
                type="button"
                aria-label={name}
                aria-pressed={date === selected}
                aria-current={date === today ? 'date' : undefined}
                disabled={date > today}
                onClick={() => onSelect(date)}
              >
                <span>{index + 1}</span>
                <span className="calendar-marks">
                  {statuses.map((status, position) => (
                    <StatusIcon key={position} status={status} size={9} />
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <ul className="calendar-key">
        {STATUSES.map((status) => (
          <li key={status}>
            <StatusIcon status={status} />
            {STATUS_LABELS[status]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CalendarView({ today }) {
  const { add } = useEditor();
  const [params, change] = useFilters();
  const requested = params.get('day');
  const selected = isDate(requested) && requested <= today ? requested : today;
  const month = shiftMonth(selected, 0);
  const isCurrent = month === shiftMonth(today, 0);
  const source = useApi(`/reports/range?from=${month}&to=${addDays(shiftMonth(month, 1), -1)}`);

  function moveMonth(months) {
    const start = shiftMonth(month, months);
    const end = addDays(shiftMonth(start, 1), -1);
    change({ day: end > today ? today : months < 0 ? end : start });
  }

  return (
    <Loadable source={source} height={460}>
      {({ report }) => {
        const readings = report.readings.filter((reading) => reading.date === selected);
        return (
          <div className="history-calendar">
            <section className="card" aria-labelledby="month-heading">
              <div className="card-head">
                <h2 id="month-heading" aria-live="polite">
                  <CalendarDays aria-hidden="true" />
                  {formatDate(month, { month: 'long', year: 'numeric' })}
                </h2>
                <div className="button-group">
                  <button type="button" className="icon-button" aria-label="Previous month" onClick={() => moveMonth(-1)}>
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button type="button" className="icon-button" aria-label="Next month" disabled={isCurrent} onClick={() => moveMonth(1)}>
                    <ChevronRight aria-hidden="true" />
                  </button>
                </div>
              </div>
              <MonthGrid month={month} days={report.readings} selected={selected} today={today} onSelect={(day) => change({ day })} />
            </section>
            <div className="stack">
              <section className="card" aria-labelledby="selected-heading">
                <h2 id="selected-heading">
                  <CalendarCheck aria-hidden="true" />
                  {formatDay(selected, today)}</h2>
                {readings.length > 0 ? <ReadingList readings={readings} /> : <p className="muted">No readings on this day.</p>}
                {readings.length < MAX_PER_DAY ? (
                  <button type="button" className="button button-secondary" onClick={() => add({ date: selected })}>
                    <Plus aria-hidden="true" />
                    Add to this day
                  </button>
                ) : (
                  <p className="muted">All {MAX_PER_DAY} readings recorded.</p>
                )}
              </section>
              {report.summary.count > 0 && (
                <section className="card" aria-labelledby="glance-heading">
                  <h2 id="glance-heading">
                    <ChartNoAxesColumn aria-hidden="true" />
                    The month at a glance
                  </h2>
                  <Summary summary={report.summary} />
                </section>
              )}
            </div>
          </div>
        );
      }}
    </Loadable>
  );
}

const FILTERS = ['from', 'to', 'context', 'status'];

function ListView({ today }) {
  const { add } = useEditor();
  const [params, change] = useFilters();
  const value = (name) => params.get(name) ?? '';
  const query = new URLSearchParams([...FILTERS, 'page'].flatMap((name) => (value(name) ? [[name, value(name)]] : [])));
  const source = useApi(`/readings${query.size ? `?${query}` : ''}`);
  const filtered = FILTERS.some(value);
  const filter = (name) => ({ value: value(name), onChange: (event) => change({ [name]: event.target.value, page: '' }) });

  return (
    <>
      <div className="filters">
        <Field label="From" type="date" max={value('to') || today} {...filter('from')} />
        <Field label="To" type="date" min={value('from')} max={today} {...filter('to')} />
        <Field label="Moment" as="select" {...filter('context')}>
          <option value="">Any moment</option>
          {CONTEXTS.map((context) => (
            <option key={context.value} value={context.value}>
              {context.label}
            </option>
          ))}
        </Field>
        <Field label="Status" as="select" {...filter('status')}>
          <option value="">Any status</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </Field>
        {filtered && (
          <button type="button" className="button button-quiet" onClick={() => change(Object.fromEntries([...FILTERS, 'page'].map((name) => [name, ''])))}>
            Clear filters
          </button>
        )}
      </div>
      <Loadable source={source} height={400}>
        {(data) => {
          if (data.readings.length === 0 && data.page > 1) {
            return (
              <div className="card empty">
                <p>There is nothing on this page any more.</p>
                <button type="button" className="button button-secondary" onClick={() => change({ page: String(data.totalPages) })}>
                  Go to the last page
                </button>
              </div>
            );
          }
          if (data.readings.length === 0) {
            return (
              <div className="card empty">
                <p>{filtered ? 'No readings match these filters.' : 'No readings yet.'}</p>
                {!filtered && (
                  <button type="button" className="button" onClick={() => add()}>
                    <Plus aria-hidden="true" />
                    Record your first reading
                  </button>
                )}
              </div>
            );
          }
          return (
            <>
              <p className="muted">{plural(data.total, 'reading')}</p>
              {[...Map.groupBy(data.readings, (reading) => reading.date)].map(([date, readings]) => (
                <section key={date} className="card day-group">
                  <h2>{formatDay(date, today)}</h2>
                  <ReadingList readings={readings} />
                </section>
              ))}
              {data.totalPages > 1 && (
                <nav className="pager" aria-label="Pages">
                  <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>
                    Newer
                  </button>
                  <span>
                    Page {data.page} of {data.totalPages}
                  </span>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={data.page >= data.totalPages}
                    onClick={() => change({ page: String(data.page + 1) })}
                  >
                    Older
                  </button>
                </nav>
              )}
            </>
          );
        }}
      </Loadable>
    </>
  );
}

export function HistoryPage() {
  const { date: today } = useNow();
  const [params] = useSearchParams();
  const view = params.get('view') === 'list' ? 'list' : 'calendar';
  return (
    <>
      <div className="page-head">
        <h1>History</h1>
        <div className="page-tools">
          <Segments
            label="View"
            current={view}
            options={[
              { value: 'calendar', label: 'Calendar', to: '/history' },
              { value: 'list', label: 'List', to: '/history?view=list' },
            ]}
          />
          <a className="button button-secondary" href="/api/readings/export" download>
            <Download aria-hidden="true" />
            Export CSV
          </a>
        </div>
      </div>
      {view === 'list' ? <ListView today={today} /> : <CalendarView today={today} />}
    </>
  );
}
