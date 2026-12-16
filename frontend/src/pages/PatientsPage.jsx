import { ChevronRight, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { Loadable } from '../components/Loadable.jsx';
import { StatusTag } from '../components/Status.jsx';
import { useAuth } from '../context/auth.js';
import { useApi } from '../hooks/useApi.js';
import { formatDate } from '../lib/dates.js';
import { fromMgdl, slotLabel, statusOf } from '../lib/glucose.js';

function Latest({ patient: { unit, targetLow, targetHigh, latestReading: latest } }) {
  if (!latest) return <span className="muted">No readings yet</span>;
  return (
    <>
      <span className="muted">
        Latest: {fromMgdl(latest.value, unit)} {unit}, {slotLabel(latest.slot).toLowerCase()}, {formatDate(latest.date)}
      </span>
      <StatusTag status={statusOf(latest.value, { low: targetLow, high: targetHigh })} />
    </>
  );
}

/** A doctor's first page: the patients who gave them access. */
export function PatientsPage() {
  const { user } = useAuth();
  const source = useApi('/doctor/patients');
  return (
    <>
      <h1>Your patients</h1>
      <p className="muted">People who chose to show you their reports. You can read them, not change them.</p>
      <Loadable source={source} height={240}>
        {({ patients }) =>
          patients.length === 0 ? (
            <div className="card empty">
              <p>No patient has added you yet.</p>
              <p className="muted">
                Ask your patient to open “Doctor and family” in Sweety and enter <strong className="wrap">{user.email}</strong>.
              </p>
            </div>
          ) : (
            <ul className="menu patients">
              {patients.map((patient) => (
                <li key={patient.id}>
                  <Link to={`/patients/${patient.id}`}>
                    <UserRound aria-hidden="true" />
                    <span>
                      <strong className="wrap">{patient.fullName}</strong>
                      <Latest patient={patient} />
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
    </>
  );
}
