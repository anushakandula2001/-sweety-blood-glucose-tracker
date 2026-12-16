import { ReportBrowser } from '../components/ReportBrowser.jsx';
import { useAuth } from '../context/auth.js';
import { useNow } from '../hooks/useNow.js';

export function ReportsPage() {
  const { user } = useAuth();
  const { date } = useNow();
  return (
    <>
      <h1 className="no-print">Reports</h1>
      <ReportBrowser apiPath="/reports" today={date} patientName={user.fullName} exportable />
    </>
  );
}
