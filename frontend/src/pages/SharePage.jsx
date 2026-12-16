import { ClipboardList, Eye, HeartHandshake, MessageCircleQuestionMark, Printer, Share2, Stethoscope, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Alert } from '../components/Alert.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { Field } from '../components/Field.jsx';
import { Loadable } from '../components/Loadable.jsx';
import { MyDoctors } from '../components/MyDoctors.jsx';
import { Segments } from '../components/Segments.jsx';
import { ShareDialog } from '../components/ShareDialog.jsx';
import { VisitSummary } from '../components/VisitSummary.jsx';
import { useAuth } from '../context/auth.js';
import { useApi } from '../hooks/useApi.js';
import { useForm } from '../hooks/useForm.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { useNow } from '../hooks/useNow.js';
import { api } from '../lib/api.js';
import { formatDate } from '../lib/dates.js';
import { checkRequired } from '../lib/validation.js';

const PERIODS = ['14', '30', '90'];

function Questions({ onChanged }) {
  const source = useApi('/visit/questions');
  const [error, setError] = useState(null);
  const changed = () => {
    source.reload();
    onChanged();
  };
  const form = useForm({
    initial: { text: '' },
    validate: ({ text }) => ({ text: checkRequired(text, 'Enter a question.') }),
    async submit(values, reset) {
      await api.post('/visit/questions', values);
      reset();
      changed();
    },
  });
  return (
    <section className="card no-print" aria-labelledby="questions-heading">
      <h2 id="questions-heading"><MessageCircleQuestionMark aria-hidden="true" />Questions for your doctor</h2>
      <Loadable source={source} height={40}>
        {({ questions }) =>
          questions.length > 0 && (
            <ul className="rows">
              {questions.map(({ id, text }) => (
                <li key={id}>
                  <p className="wrap">{text}</p>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Delete question: ${text}`}
                    onClick={() => api.delete(`/visit/questions/${id}`).then(changed, (failure) => setError(failure.message))}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
      {(form.formError ?? error) && <Alert>{form.formError ?? error}</Alert>}
      <form onSubmit={form.onSubmit} noValidate>
        <Field
          label="Write it down when you think of it"
          maxLength={300}
          autoComplete="off"
          placeholder="Why am I often high before dinner?"
          {...form.field('text')}
        />
        <button type="submit" className="button button-secondary" disabled={form.submitting}>
          Add question
        </button>
      </form>
    </section>
  );
}

function Links({ source }) {
  const [stopping, setStopping] = useState(null);
  return (
    <Loadable source={source} height={60}>
      {({ links }) =>
        links.length > 0 && (
          <section className="card no-print" aria-labelledby="links-heading">
            <h2 id="links-heading"><Eye aria-hidden="true" />Links you have shared</h2>
            <ul className="rows">
              {links.map((link) => (
                <li key={link.id}>
                  {link.kind === 'doctor' ? <Stethoscope aria-hidden="true" /> : <Users aria-hidden="true" />}
                  <p className="wrap">
                    <strong>{link.label}</strong>
                    <br />
                    <span className="muted">
                      {link.kind === 'doctor' ? `${formatDate(link.from)} to ${formatDate(link.to)}` : 'Always the last 7 days'}. Until{' '}
                      {formatDate(link.expiresAt.slice(0, 10))}.{' '}
                      {link.viewCount === 0 ? 'Not opened yet.' : `Opened ${link.viewCount === 1 ? 'once' : `${link.viewCount} times`}.`}
                    </span>
                  </p>
                  <button type="button" className="button button-secondary" aria-label={`Stop sharing with ${link.label}`} onClick={() => setStopping(link)}>
                    Stop sharing
                  </button>
                </li>
              ))}
            </ul>
            {stopping && (
              <ConfirmDialog
                title={`Stop sharing with ${stopping.label}?`}
                confirmLabel="Stop sharing"
                onClose={() => setStopping(null)}
                onConfirm={async () => {
                  await api.delete(`/visit/links/${stopping.id}`);
                  source.reload();
                }}
              >
                The link stops working at once. You can create a new one at any time.
              </ConfirmDialog>
            )}
          </section>
        )
      }
    </Loadable>
  );
}

export function SharePage() {
  const { user } = useAuth();
  const { date } = useNow();
  const { targetText, unit } = useGlucose();
  const [params] = useSearchParams();
  const days = PERIODS.includes(params.get('days')) ? params.get('days') : '30';
  const visit = useApi(`/visit?days=${days}`, date);
  const links = useApi('/visit/links', date);
  const [sharing, setSharing] = useState(null);

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Doctor and family</h1>
          <p className="muted">Arrive prepared, and choose who can follow along.</p>
        </div>
      </div>
      <div className="share-tools no-print">
        <Questions onChanged={visit.reload} />
        <div className="stack">
          <MyDoctors />
          <Links source={links} />
          <section className="card no-print" aria-labelledby="family-heading">
            <div className="card-head">
              <div>
                <h2 id="family-heading"><HeartHandshake aria-hidden="true" />Someone close to you</h2>
                <p className="muted">Let them see your last 7 days. You can stop at any time.</p>
              </div>
              <button type="button" className="button button-secondary" onClick={() => setSharing('family')}>
                <Users aria-hidden="true" />
                Share with family
              </button>
            </div>
          </section>
        </div>
      </div>

      <div className="page-head">
        <div>
          <h2 className="report-title"><ClipboardList aria-hidden="true" />Summary for your doctor</h2>
          <p className="print-only">
            {user.fullName}. Last {days} days up to {formatDate(date)}. Target range {targetText} {unit}.
          </p>
        </div>
        <div className="page-tools no-print">
          <Segments
            label="Period"
            current={days}
            options={PERIODS.map((value) => ({ value, label: `${value} days`, to: `/share?days=${value}` }))}
          />
          <button type="button" className="button" onClick={() => setSharing('doctor')}>
            <Share2 aria-hidden="true" />
            Share with doctor
          </button>
          <button type="button" className="button button-secondary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print
          </button>
        </div>
      </div>
      <Loadable source={visit} height={600}>
        {(data) => <VisitSummary visit={data.visit} heading="h3" />}
      </Loadable>
      {sharing && <ShareDialog kind={sharing} period={Number(days)} onClose={() => setSharing(null)} onCreated={links.reload} />}
    </>
  );
}
