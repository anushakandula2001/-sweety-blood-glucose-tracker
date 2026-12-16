import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { checkRequired } from '../lib/validation.js';
import { MOMENTS, momentLabel } from '../lib/words.js';
import { Alert } from './Alert.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Field } from './Field.jsx';
import { Loadable } from './Loadable.jsx';

export function MedicineList() {
  const source = useApi('/medications');
  const [removing, setRemoving] = useState(null);
  const form = useForm({
    initial: { name: '', moment: 'morning' },
    validate: ({ name }) => ({ name: checkRequired(name, 'Enter the name of the medicine.') }),
    async submit(values, reset) {
      await api.post('/medications', values);
      reset();
      source.reload();
    },
  });
  return (
    <>
      <Loadable source={source} height={60}>
        {({ medications }) =>
          medications.length > 0 && (
            <ul className="rows">
              {medications.map((medicine) => (
                <li key={medicine.id}>
                  <p>
                    <strong>{medicine.name}</strong> <span className="muted">{momentLabel(medicine.moment)}</span>
                  </p>
                  <button type="button" className="icon-button" aria-label={`Remove ${medicine.name}`} onClick={() => setRemoving(medicine)}>
                    <Trash2 aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
      <form onSubmit={form.onSubmit} noValidate>
        {form.formError && <Alert>{form.formError}</Alert>}
        <div className="field-row">
          <Field label="Medicine" maxLength={80} autoComplete="off" {...form.field('name')} />
          <Field label="When" as="select" {...form.field('moment')}>
            {MOMENTS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Field>
        </div>
        <button type="submit" className="button button-secondary" disabled={form.submitting}>
          Add medicine
        </button>
      </form>
      <p className="field-hint">Names only. Sweety never stores or suggests doses.</p>
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          confirmLabel="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await api.delete(`/medications/${removing.id}`);
            source.reload();
          }}
        >
          It disappears from Today and from new summaries for your doctor. This does not mean you should stop taking it.
        </ConfirmDialog>
      )}
    </>
  );
}
