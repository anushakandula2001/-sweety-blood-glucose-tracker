import { Bell, CalendarPlus, Download, Droplet, Eye, FolderLock, LockKeyhole, LogOut, Monitor, MonitorDown, Moon, Pill, Smartphone, Sun, UserRound } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Alert } from '../components/Alert.jsx';
import { Choice } from '../components/Choice.jsx';
import { Dialog } from '../components/Dialog.jsx';
import { Field } from '../components/Field.jsx';
import { MedicineList } from '../components/MedicineList.jsx';
import { PreferencesForm } from '../components/PreferencesForm.jsx';
import { TextSizeChoice } from '../components/TextSizeChoice.jsx';
import { useAuth } from '../context/auth.js';
import { useTheme } from '../hooks/useDeviceSetting.js';
import { useForm } from '../hooks/useForm.js';
import { useLogOut } from '../hooks/useLogOut.js';
import { useNow } from '../hooks/useNow.js';

import { api } from '../lib/api.js';
import { outbox } from '../lib/device.js';
import { download } from '../lib/download.js';
import { installOffer, isInstalled } from '../lib/install.js';
import { planCalendar } from '../lib/plan.js';
import { checkNewPassword, checkRequired } from '../lib/validation.js';

function Section({ id, icon: Icon, title, description, children }) {
  return (
    <section className="card" id={id}>
      <div>
        <h2>
          <Icon aria-hidden="true" />
          {title}
        </h2>
        <p className="field-hint">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Reminders() {
  const { user } = useAuth();
  const { date } = useNow();
  if (user.plan.length === 0) return <p className="muted">Add checks to your daily plan above to create reminders.</p>;
  return (
    <>
      <p>
        Open the file on your phone or computer to add {user.plan.length === 1 ? 'a daily alert' : `${user.plan.length} daily alerts`} to your own
        calendar. They work even when Sweety is closed.
      </p>
      <button type="button" className="button button-secondary" onClick={() => download('sweety-reminders.ics', planCalendar(user.plan, date), 'text/calendar')}>
        <CalendarPlus aria-hidden="true" />
        Download reminders
      </button>
      <p className="field-hint">If you change your plan later, delete the old alerts from your calendar and download again.</p>
    </>
  );
}

function Install() {
  const offer = useSyncExternalStore(installOffer.subscribe, installOffer.get);
  if (isInstalled()) return <p>Sweety is installed on this device.</p>;
  if (offer) {
    return (
      <button type="button" className="button button-secondary" onClick={installOffer.accept}>
        <MonitorDown aria-hidden="true" />
        Install Sweety
      </button>
    );
  }
  return (
    <ul className="bullets">
      <li>iPhone or iPad: open Sweety in Safari, tap Share, then “Add to Home Screen”.</li>
      <li>Android: open the browser menu, then tap “Install app” or “Add to Home screen”.</li>
    </ul>
  );
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const form = useForm({
    initial: { fullName: user.fullName, timezone: user.timezone },
    validate: ({ fullName }) => ({ fullName: checkRequired(fullName, 'Enter your name.') }),
    async submit(values) {
      setUser((await api.put('/account/profile', values)).user);
      toast.success('Profile saved');
    },
  });
  // Browsers differ in which names they list, so always include the current one.
  const zones = [...new Set([user.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort();
  return (
    <form onSubmit={form.onSubmit} noValidate>
      {form.formError && <Alert>{form.formError}</Alert>}
      <Field label="Full name" autoComplete="name" maxLength={100} {...form.field('fullName')} />
      <Field
        label="Time zone"
        as="select"
        hint="Decides when your day starts and ends. Readings already saved keep their date and time."
        {...form.field('timezone')}
      >
        {zones.map((zone) => (
          <option key={zone}>{zone}</option>
        ))}
      </Field>
      <button type="submit" className="button" disabled={form.submitting}>
        Save profile
      </button>
    </form>
  );
}

function PasswordForm() {
  const form = useForm({
    initial: { currentPassword: '', newPassword: '' },
    validate: ({ currentPassword, newPassword }) => ({
      currentPassword: checkRequired(currentPassword, 'Enter your current password.'),
      newPassword: checkNewPassword(newPassword),
    }),
    async submit(values, reset) {
      await api.put('/account/password', values);
      reset();
      toast.success('Password changed. Your other devices have been logged out.');
    },
  });
  return (
    <form onSubmit={form.onSubmit} noValidate>
      {form.formError && <Alert>{form.formError}</Alert>}
      <Field label="Current password" type="password" autoComplete="current-password" {...form.field('currentPassword')} />
      <Field label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." {...form.field('newPassword')} />
      <button type="submit" className="button" disabled={form.submitting}>
        Change password
      </button>
    </form>
  );
}

function DeleteAccountDialog({ onClose }) {
  const { user, setUser } = useAuth();
  const form = useForm({
    initial: { password: '' },
    validate: ({ password }) => ({ password: checkRequired(password, 'Enter your password.') }),
    async submit(values) {
      await api.delete('/account', values);
      outbox.clear(user.id);
      setUser(null);
      toast.success('Your account has been deleted');
    },
  });
  return (
    <Dialog title="Delete your account?" onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate>
        {form.formError && <Alert>{form.formError}</Alert>}
        <p>{user.role === 'doctor' ? 'Your account' : 'Your account and all your readings'} will be permanently deleted. This cannot be undone.</p>
        <Field label="Enter your password to confirm" type="password" autoComplete="current-password" {...form.field('password')} />
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-danger" disabled={form.submitting}>
            Delete account
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const THEMES = [
  { value: 'light', label: 'Light', icon: <Sun aria-hidden="true" /> },
  { value: 'dark', label: 'Dark', icon: <Moon aria-hidden="true" /> },
  { value: 'system', label: 'Same as device', icon: <Monitor aria-hidden="true" /> },
];

export function SettingsPage() {
  const { user } = useAuth();
  const [theme, setTheme] = useTheme();
  const logOut = useLogOut();
  const isDoctor = user.role === 'doctor';
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Logged in as {user.email}</p>
        </div>
        <button type="button" className="button button-secondary mobile-only" onClick={logOut}>
          <LogOut aria-hidden="true" />
          Log out
        </button>
      </div>
      <div className="settings">
        <Section icon={Eye} title="Comfort" description="Easier on the eyes. Remembered on this device.">
          <TextSizeChoice />
          <Choice label="Theme" options={THEMES} value={theme} onChange={setTheme} />
        </Section>
        {!isDoctor && (
          <>
            <Section icon={Droplet} title="Glucose" description="Your unit, target range and daily plan, used on every screen.">
              <PreferencesForm submitLabel="Save preferences" onSaved={() => toast.success('Preferences saved')} />
            </Section>
            <Section icon={Bell} title="Reminders" description="Daily alerts for the checks in your plan.">
              <Reminders />
            </Section>
            <Section id="medicines" icon={Pill} title="Medicines" description="Tick them off on Today. Your doctor’s summary shows how often.">
              <MedicineList />
            </Section>
          </>
        )}
        <Section icon={Smartphone} title="On your home screen" description="Opens like an app, also without internet.">
          <Install />
        </Section>
        <Section icon={UserRound} title="Profile" description="Your name and where your day happens.">
          <ProfileForm />
        </Section>
        <Section icon={LockKeyhole} title="Password" description="Changing it logs out your other devices.">
          <PasswordForm />
        </Section>
        <Section icon={FolderLock} title="Your data" description={isDoctor ? 'Your patients keep theirs.' : 'It belongs to you. Take it with you, or remove it.'}>
          {!isDoctor && (
            <a className="button button-secondary" href="/api/readings/export" download>
              <Download aria-hidden="true" />
              Export all readings (CSV)
            </a>
          )}
          <button type="button" className="button button-quiet text-danger" onClick={() => setDeleting(true)}>
            Delete account…
          </button>
        </Section>
      </div>
      {deleting && <DeleteAccountDialog onClose={() => setDeleting(false)} />}
    </>
  );
}
