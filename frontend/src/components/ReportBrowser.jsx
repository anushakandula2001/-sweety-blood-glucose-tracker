import { CalendarDays, CalendarRange, Download, List, Printer } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Field } from './Field.jsx';
import { GlucoseChart } from './GlucoseChart.jsx';
import { Loadable } from './Loadable.jsx';
import { LongTable } from './LongTable.jsx';
import { ReadingsTable } from './ReadingsTable.jsx';
import { Segments } from './Segments.jsx';
import { Summary } from './Summary.jsx';
import { useApi } from '../hooks/useApi.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { addDays, formatDate, formatLongDate } from '../lib/dates.js';

const TYPES = {
  daily: { label: 'Daily', hint: 'That day.' },
  'month-to-date': { label: 'Month to date', hint: 'From the 1st of its month up to this date.' },
  monthly: { label: 'Monthly', hint: 'The whole month before the one of this date.' },
  range: { label: 'Custom range' },
};

function DailyBreakdown({ days }) {
  const { show } = useGlucose();
  return (
    <LongTable count={days.length} label="days">
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Figures for each day">
      <table>
        <caption className="visually-hidden">Figures for each day with readings</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col" className="number">Readings</th>
            <th scope="col" className="number">Lowest</th>
            <th scope="col" className="number">Highest</th>
            <th scope="col" className="number">Average</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <td className="nowrap">{formatDate(day.date)}</td>
              <td className="number">{day.count}</td>
              <td className="number">{show(day.minimum)}</td>
              <td className="number">{show(day.maximum)}</td>
              <td className="number">{show(day.average.toFixed(1))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </LongTable>
  );
}

/** One report: figures, chart and tables. */
function Report({ report, patientName, exportable }) {
  const { summary, type, from, to } = report;
  const oneDay = from === to;
  const { unit, targetText } = useGlucose();
  return (
    <>
      <div className="page-head">
        <div>
          <h2 className="report-title">{TYPES[type].label} report</h2>
          <p className="muted">{type === 'daily' ? formatLongDate(from) : `${formatDate(from)} to ${formatDate(to)}`}</p>
          <p className="print-only">
            {patientName}. Target range {targetText} {unit}.
          </p>
        </div>
        {summary.count > 0 && (
          <div className="button-group no-print">
            {exportable && (
              <a className="button button-secondary" href={`/api/readings/export?from=${from}&to=${to}`} download>
                <Download aria-hidden="true" />
                Export CSV
              </a>
            )}
            <button type="button" className="button button-secondary" onClick={() => window.print()}>
              <Printer aria-hidden="true" />
              Print
            </button>
          </div>
        )}
      </div>
      {summary.count === 0 ? (
        <p className="card empty">No readings were recorded in this period.</p>
      ) : (
        <>
          <section className="card" aria-label="Summary">
            <Summary summary={summary} />
          </section>
          <section className="card">
            <h3>
              <CalendarRange aria-hidden="true" />
              {oneDay ? 'Through the day' : `Day by day (${summary.daysWithReadings} ${summary.daysWithReadings === 1 ? 'day' : 'days'} with readings)`}
            </h3>
            <GlucoseChart key={`${type}${from}${to}`} trend={!oneDay} report={report} />
          </section>
          <div className="report-tables">
            {!oneDay && (
              <section className="card">
                <h3>
                  <CalendarDays aria-hidden="true" />
                  Each day
                </h3>
                <DailyBreakdown days={report.days} />
              </section>
            )}
            <section className="card">
              <h3>
                <List aria-hidden="true" />
                All readings
              </h3>
              <ReadingsTable caption="Every reading in this report, oldest first" readings={report.readings} />
            </section>
          </div>
        </>
      )}
    </>
  );
}

/**
 * The choice of report and date, kept in the address, and the report itself. `apiPath` is where the reports come from:
 * the patient's own, or those of a patient that a doctor is looking at. `today` is the patient's own.
 */
export function ReportBrowser({ apiPath, today, patientName, exportable = false }) {
  const [params, setParams] = useSearchParams();
  const type = Object.hasOwn(TYPES, params.get('type') ?? '') ? params.get('type') : 'daily';
  const { hint } = TYPES[type];
  const date = params.get('date') ?? '';
  const to = params.get('to') || today;
  const from = params.get('from') || addDays(today, -13);

  const query = new URLSearchParams(type === 'range' ? { from, to } : date ? { date } : {});
  const source = useApi(`${apiPath}/${type}${query.size ? `?${query}` : ''}`, today);
  const change = (changes) =>
    setParams(Object.fromEntries(Object.entries({ type, ...changes }).filter(([, value]) => value)), { replace: true });

  return (
    <>
      <div className="toolbar">
        <Segments
          label="Report type"
          current={type}
          options={Object.entries(TYPES).map(([value, { label }]) => ({ value, label, to: `?type=${value}${date && value !== 'range' ? `&date=${date}` : ''}` }))}
        />
        <div className="filters">
          {type !== 'range' ? (
            <Field label="Selected date" hint={hint} type="date" max={today} value={date || today} onChange={(event) => change({ date: event.target.value })} />
          ) : (
            <>
              <Field label="From" type="date" max={to} value={from} onChange={(event) => change({ from: event.target.value, to })} />
              <Field label="To" type="date" min={from} max={today} value={to} onChange={(event) => change({ from, to: event.target.value })} />
            </>
          )}
        </div>
      </div>
      <Loadable source={source} height={600}>
        {({ report }) => <Report report={report} patientName={patientName} exportable={exportable} />}
      </Loadable>
    </>
  );
}
