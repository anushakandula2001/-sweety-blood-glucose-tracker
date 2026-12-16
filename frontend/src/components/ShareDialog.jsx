import { Copy, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { formatDate } from '../lib/dates.js';
import { checkRequired } from '../lib/validation.js';
import { Alert } from './Alert.jsx';
import { Choice } from './Choice.jsx';
import { Dialog } from './Dialog.jsx';
import { Field } from './Field.jsx';

const days = (...values) => values.map((value) => ({ value, label: value === 1 ? '1 day' : `${value} days` }));

function ReadyLink({ link, token, onClose }) {
  const url = `${window.location.origin}/shared#${token}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Select the link and copy it yourself.');
    }
  }
  return (
    <>
      <p>
        Send this link to {link.label}. It works until {formatDate(link.expiresAt.slice(0, 10))}, without an account. Anyone who has it can open it, so
        send it only to them.
      </p>
      <Field label="Link" readOnly value={url} onFocus={(event) => event.target.select()} hint="Copy it now. For your safety, it is not shown again." />
      <div className="dialog-actions">
        {navigator.share && (
          <button
            type="button"
            className="button button-secondary"
            // Closing the share sheet rejects, which is not an error.
            onClick={() => navigator.share({ title: 'My glucose summary', url }).catch(() => {})}
          >
            <Share2 aria-hidden="true" />
            Send
          </button>
        )}
        <button type="button" className="button" onClick={copy}>
          <Copy aria-hidden="true" />
          Copy link
        </button>
        <button type="button" className="button button-secondary" onClick={onClose}>
          Done
        </button>
      </div>
    </>
  );
}

/** Creates a link. `kind` is 'doctor' (a fixed period, for a visit) or 'family' (always the last 7 days). */
export function ShareDialog({ kind, period, onClose, onCreated }) {
  const doctor = kind === 'doctor';
  const [created, setCreated] = useState(null);
  const form = useForm({
    initial: { label: '', expiresInDays: doctor ? 7 : 30, includeNotes: false },
    validate: ({ label }) => ({ label: checkRequired(label, 'Enter who this is for.') }),
    async submit({ label, expiresInDays, includeNotes }) {
      setCreated(await api.post('/visit/links', { kind, label, expiresInDays, ...(doctor && { days: period, includeNotes }) }));
      onCreated();
    },
  });
  return (
    <Dialog title={created ? 'Your link is ready' : doctor ? 'Share with your doctor' : 'Share with family'} onClose={onClose}>
      {created ? (
        <ReadyLink {...created} onClose={onClose} />
      ) : (
        <form onSubmit={form.onSubmit} noValidate>
          {form.formError && <Alert>{form.formError}</Alert>}
          <p>
            {doctor
              ? `They see the summary of the last ${period} days, with your name, questions, experiments and medicines.`
              : 'They see your name and the readings of the last 7 days, always up to date. They do not see notes, medicines, experiments or questions.'}
          </p>
          <Field label="Who is it for?" maxLength={60} placeholder={doctor ? 'Dr Mehta' : 'My daughter'} {...form.field('label')} />
          <Choice
            label="Stops working after"
            className="choice-chips"
            options={doctor ? days(1, 7, 30) : days(7, 30, 90)}
            value={form.values.expiresInDays}
            onChange={(value) => form.setValue('expiresInDays', value)}
          />
          {doctor && (
            <label className="check">
              <input type="checkbox" checked={form.values.includeNotes} onChange={(event) => form.setValue('includeNotes', event.target.checked)} />
              Include the notes I wrote with my readings
            </label>
          )}
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button" disabled={form.submitting}>
              Create link
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
