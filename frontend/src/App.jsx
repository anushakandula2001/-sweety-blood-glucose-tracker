import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { Layout } from './components/Layout.jsx';
import { useAuth } from './context/auth.js';
import { EditorProvider } from './context/EditorProvider.jsx';
import { useTheme } from './hooks/useDeviceSetting.js';
import { ExperimentsPage } from './pages/ExperimentsPage.jsx';
import { HistoryPage } from './pages/HistoryPage.jsx';
import { InsightsPage } from './pages/InsightsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { MenuPage } from './pages/MenuPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PatientPage } from './pages/PatientPage.jsx';
import { PatientsPage } from './pages/PatientsPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { SharedPage } from './pages/SharedPage.jsx';
import { SharePage } from './pages/SharePage.jsx';
import { TodayPage } from './pages/TodayPage.jsx';
import { WelcomePage } from './pages/WelcomePage.jsx';

/** Every page that needs a login. Without one, the visitor logs in first. */
function MembersOnly() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return (
    // A new user gets a new provider, so nothing carries over between accounts.
    <EditorProvider key={user.id}>
      <Outlet />
    </EditorProvider>
  );
}

/** Login and register. After logging in, visitors return to the page they came for. */
function GuestsOnly({ next }) {
  const { user } = useAuth();
  const location = useLocation();
  return user ? <Navigate to={next ?? location.state?.from ?? '/'} replace /> : <Outlet />;
}

export function App() {
  const [theme] = useTheme();
  const isDoctor = useAuth().user?.role === 'doctor';
  return (
    <>
      <Routes>
        <Route path="/shared" element={<SharedPage />} />
        <Route element={<GuestsOnly />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>
        <Route element={<GuestsOnly next="/welcome" />}>
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        {isDoctor && (
          <Route element={<Layout />}>
            <Route index element={<PatientsPage />} />
            <Route path="/patients/:id" element={<PatientPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        )}
        {!isDoctor && (
          <Route element={<MembersOnly />}>
            <Route path="/welcome" element={<WelcomePage />} />
            <Route element={<Layout />}>
              <Route index element={<TodayPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/insights" element={<InsightsPage />} />
              <Route path="/experiments" element={<ExperimentsPage />} />
              <Route path="/menu" element={<MenuPage />} />
              <Route path="/share" element={<SharePage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        )}
      </Routes>
      <Toaster theme={theme} position="top-center" />
    </>
  );
}
