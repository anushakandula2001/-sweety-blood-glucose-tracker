import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Loadable } from '../components/Loadable.jsx';
import { ReportBrowser } from '../components/ReportBrowser.jsx';
import { PatientContext } from '../context/patient.js';
import { useApi } from '../hooks/useApi.js';
import { nowIn } from '../lib/dates.js';
import { fromMgdl } from '../lib/glucose.js';

/** The reports of one patient, for their doctor: in the patient's own unit, target range and time zone. */
export function PatientPage() {
  const path = `/doctor/patients/${useParams().id}`;
  const source = useApi(path);
  return (
    <>
      <Link className="button button-quiet back no-print" to="/">
        <ArrowLeft aria-hidden="true" />
        Your patients
      </Link>
      <Loadable source={source} height={600}>
        {({ patient }) => (
          <PatientContext value={patient}>
            <h1 className="wrap no-print">{patient.fullName}</h1>
            <p className="muted no-print">
              Target range {fromMgdl(patient.targetLow, patient.unit)}–{fromMgdl(patient.targetHigh, patient.unit)} {patient.unit}. Notes stay private
              to the patient.
            </p>
            <ReportBrowser apiPath={`${path}/reports`} today={nowIn(patient.timezone).date} patientName={patient.fullName} />
          </PatientContext>
        )}
      </Loadable>
    </>
  );
}
