import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Alert } from '../components/Alert.jsx';
import { Brand } from '../components/Brand.jsx';
import { VisitSummary } from '../components/VisitSummary.jsx';
import { PatientContext } from '../context/patient.js';
import { api } from '../lib/api.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { contextLabel } from '../lib/glucose.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { StatusTag } from '../components/Status.jsx';

function Latest({ readings }) {
  const { show, unit, statusOf } = useGlucose();
  const latest = readings.at(-1);
  if (!latest) return null;
  return (
    <section className="card">
      <h2>Latest reading</h2>
      <p className="insight-value">
        {show(latest.value)} <span className="unit">{unit}</span>
      </p>
      <p className="day-detail">
        <StatusTag status={statusOf(latest.value)} />
        <span>
          {formatDate(latest.date)} at {formatTime(latest.time)}, {contextLabel(latest.context).toLowerCase()}
        </span>
      </p>
    </section>
  );
}

function Header({ shared }) {
  const { targetText, unit } = useGlucose();
  const { patient, report, kind, expiresAt } = shared;
  return (
    <div className="page-head">
      <div>
        <h1 className="wrap">{kind === 'doctor' ? `${patient.fullName}: glucose summary` : `${patient.fullName}: last 7 days`}</h1>
        <p className="muted">
          {formatDate(report.from)} to {formatDate(report.to)}. Target range {targetText} {unit}.
        </p>
        <p className="muted no-print">
          Shared by {patient.fullName} until {formatDate(expiresAt.slice(0, 10))}. Read only. Please keep this link private.
        </p>
      </div>
      <button type="button" className="button button-secondary no-print" onClick={() => window.print()}>
        <Printer aria-hidden="true" />
        Print
      </button>
    </div>
  );
}

/** What a doctor or relative sees. The token is in the # part of the address, which browsers never send to a server. */
export function SharedPage() {
  const token = useLocation().hash.slice(1);
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    api.post('/shared', { token }).then(
      ({ shared }) => current && setState({ shared }),
      (error) => current && setState({ error }),
    );
    return () => {
      current = false;
    };
  }, [token, attempt]);

  const { shared, error } = state;
  return (
    <main className="shared">
      <Brand />
      {error && (
        <>
          <h1>This page cannot be shown</h1>
          <Alert onRetry={error.unreachable ? () => setAttempt(attempt + 1) : undefined}>
            {error.status === 404 || error.status === 400
              ? 'This link has expired or is no longer shared. Ask the person who sent it for a new one.'
              : error.message}
          </Alert>
        </>
      )}
      {!shared && !error && <p role="status">Loading…</p>}
      {shared && (
        <PatientContext value={shared.patient}>
          <Header shared={shared} />
          {shared.kind === 'family' && <Latest readings={shared.report.readings} />}
          <VisitSummary visit={shared} />
          <footer className="muted">
            Recorded by the patient with a home meter. Sweety keeps records and is not medical advice.
            {shared.kind === 'family' && ' This page is not a live alarm. If you are worried, call.'}
          </footer>
        </PatientContext>
      )}
    </main>
  );
}
