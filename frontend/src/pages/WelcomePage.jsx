import { Link, useNavigate } from 'react-router';
import { Brand } from '../components/Brand.jsx';
import { PreferencesForm } from '../components/PreferencesForm.jsx';
import { TextSizeChoice } from '../components/TextSizeChoice.jsx';
import { useAuth } from '../context/auth.js';

export function WelcomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  return (
    <main className="welcome">
      <Brand />
      <h1>Welcome, {user.fullName.split(' ')[0]}. Make Sweety yours.</h1>
      <p className="muted">These settings shape every screen. You can change them at any time.</p>
      <section className="card">
        <TextSizeChoice />
        <PreferencesForm submitLabel="Save and start" suggestPlan onSaved={() => navigate('/', { replace: true })} />
      </section>
      <p>
        <Link to="/" replace>
          Skip for now
        </Link>
      </p>
    </main>
  );
}
