import { Link, useLocation } from 'react-router';
import { Alert } from '../components/Alert.jsx';
import { AuthPage } from '../components/AuthPage.jsx';
import { Field } from '../components/Field.jsx';
import { useAuth } from '../context/auth.js';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { checkEmail, checkRequired } from '../lib/validation.js';

export function LoginPage() {
  const { setUser } = useAuth();
  const { state } = useLocation();
  const form = useForm({
    initial: { email: '', password: '' },
    validate: ({ email, password }) => ({
      email: checkEmail(email),
      password: checkRequired(password, 'Enter your password.'),
    }),
    submit: async (values) => setUser((await api.post('/auth/login', values)).user),
  });

  return (
    <AuthPage
      title="Log in"
      intro="Record today’s readings and see your reports."
      footer={
        <>
          New to Sweety?{' '}
          <Link to="/register" state={state}>
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={form.onSubmit} noValidate>
        {form.formError && <Alert>{form.formError}</Alert>}
        <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <Field label="Password" type="password" autoComplete="current-password" {...form.field('password')} />
        <button type="submit" className="button" disabled={form.submitting}>
          {form.submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthPage>
  );
}
