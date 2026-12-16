import { Link, useLocation } from 'react-router';
import { Alert } from '../components/Alert.jsx';
import { AuthPage } from '../components/AuthPage.jsx';
import { Choice } from '../components/Choice.jsx';
import { Field } from '../components/Field.jsx';
import { useAuth } from '../context/auth.js';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { browserTimeZone } from '../lib/dates.js';
import { checkEmail, checkNewPassword, checkRequired } from '../lib/validation.js';

const ROLES = [
  { value: 'patient', label: 'I track my glucose' },
  { value: 'doctor', label: 'I am a doctor' },
];

export function RegisterPage() {
  const { setUser } = useAuth();
  const { state } = useLocation();
  const timezone = browserTimeZone();
  const form = useForm({
    initial: { role: 'patient', fullName: '', email: '', password: '' },
    validate: ({ fullName, email, password }) => ({
      fullName: checkRequired(fullName, 'Enter your name.'),
      email: checkEmail(email),
      password: checkNewPassword(password),
    }),
    submit: async (values) => setUser((await api.post('/auth/register', { ...values, timezone })).user),
  });

  return (
    <AuthPage
      title="Create your account"
      intro={
        form.values.role === 'doctor'
          ? 'Read the reports of patients who add you. Patients decide who sees their readings.'
          : 'Record up to four blood glucose readings a day. Only you can see them, unless you share them.'
      }
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={state}>
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={form.onSubmit} noValidate>
        {form.formError && <Alert>{form.formError}</Alert>}
        <Choice label="What brings you here?" className="choice-chips" options={ROLES} value={form.values.role} onChange={(role) => form.setValue('role', role)} />
        <Field label="Full name" autoComplete="name" maxLength={100} {...form.field('fullName')} />
        <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters. A few unrelated words work well."
          {...form.field('password')}
        />
        <p className="field-hint">
          Your days will follow the {timezone} time zone. You can change this later under Account.
        </p>
        <button type="submit" className="button" disabled={form.submitting}>
          {form.submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthPage>
  );
}
