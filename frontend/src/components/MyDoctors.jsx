import { Stethoscope, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useApi } from '../hooks/useApi.js';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { checkEmail } from '../lib/validation.js';
import { Alert } from './Alert.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Field } from './Field.jsx';
import { Loadable } from './Loadable.jsx';

/** The doctors with a Sweety account who can always read this patient's reports. */
export function MyDoctors() {
  const source = useApi('/account/doctors');
  const [removing, setRemoving] = useState(null);
  const form = useForm({
    initial: { email: '' },
    validate: ({ email }) => ({ email: checkEmail(email) }),
    async submit(values, reset) {
      const { doctor } = await api.post('/account/doctors', values);
      reset();
      source.reload();
      toast.success(`${doctor.fullName} can now see your reports`);
    },
  });
  return (
    <section className="card no-print" aria-labelledby="doctors-heading">
      <h2 id="doctors-heading">
        <Stethoscope aria-hidden="true" />
        Doctors with an account
      </h2>
      <p className="muted">They always see your up-to-date daily and monthly reports, but not your notes.</p>
      <Loadable source={source} height={40}>
        {({ doctors }) =>
          doctors.length > 0 && (
            <ul className="rows">
              {doctors.map((doctor) => (
                <li key={doctor.id}>
                  <p className="wrap">
                    <strong>{doctor.fullName}</strong>
                    <br />
                    <span className="muted">{doctor.email}</span>
                  </p>
                  <button type="button" className="icon-button" aria-label={`Remove ${doctor.fullName}`} onClick={() => setRemoving(doctor)}>
                    <Trash2 aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
      {form.formError && <Alert>{form.formError}</Alert>}
      <form onSubmit={form.onSubmit} noValidate>
        <Field label="Your doctor’s email" type="email" autoComplete="off" placeholder="doctor@example.com" {...form.field('email')} />
        <button type="submit" className="button button-secondary" disabled={form.submitting}>
          Give access
        </button>
      </form>
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.fullName}?`}
          confirmLabel="Remove access"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await api.delete(`/account/doctors/${removing.id}`);
            source.reload();
          }}
        >
          They can no longer see your reports. You can add them again at any time.
        </ConfirmDialog>
      )}
    </section>
  );
}
