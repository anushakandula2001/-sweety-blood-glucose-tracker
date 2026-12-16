import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { ExperimentDialog } from '../components/ExperimentDialog.jsx';
import { ListenButton } from '../components/ListenButton.jsx';
import { Loadable } from '../components/Loadable.jsx';
import { WaitingTry } from '../components/NextStep.jsx';
import { TrialResults } from '../components/TrialResults.jsx';
import { useEditor } from '../context/editor.js';
import { useApi } from '../hooks/useApi.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { useNow } from '../hooks/useNow.js';
import { api } from '../lib/api.js';
import { minutesBetween } from '../lib/dates.js';
import { nextSlot } from '../lib/glucose.js';
import { freeMeals } from '../lib/plan.js';
import { conclusionText } from '../lib/words.js';

function HowItWorks() {
  return (
    <ol className="steps">
      <li>
        <strong>Check just before you eat</strong>
        <span className="muted">Then start your meal within 10 minutes.</span>
      </li>
      <li>
        <strong>Check again two hours later</strong>
        <span className="muted">Sweety shows you the time.</span>
      </li>
      <li>
        <strong>Repeat on other days</strong>
        <span className="muted">One meal can mislead. A few tries show what is typical for you.</span>
      </li>
    </ol>
  );
}

function Experiment({ experiment, blocked, onChanged }) {
  const { addToExperiment } = useEditor();
  const glucose = useGlucose();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  const { id, title, conditionA, conditionB, tries, finished, a, b, nextCondition } = experiment;
  const answer = conclusionText(experiment, glucose);
  const order = b ? [nextCondition, nextCondition === 'a' ? 'b' : 'a'] : ['a'];
  const nameOf = (condition) => (condition === 'b' ? conditionB : conditionA);
  const setFinished = (next) =>
    api.patch(`/experiments/${id}`, { finished: next }).then(onChanged, (failure) => setError(failure.message));

  return (
    <section className="card" aria-labelledby={`title-${id}`}>
      <div className="card-head">
        <h2 id={`title-${id}`} className="wrap">
          {title}
        </h2>
        <span className="muted">
          {finished ? 'Finished' : b ? `${a.count} and ${b.count} of ${tries} tries` : `${a.count} of ${tries} tries`}
        </span>
      </div>
      {answer ? (
        <div className="answer">
          <p>{answer}</p>
          <ListenButton text={answer} />
        </div>
      ) : (
        <p className="muted">An answer needs at least 2 complete tries{b ? ' of each' : ''}.</p>
      )}
      <TrialResults experiment={experiment} />
      {error && <p className="field-error">{error}</p>}
      {!finished && blocked && <p className="muted">{blocked}</p>}
      <div className="button-group">
        {!finished &&
          !blocked &&
          order.map((condition, index) => (
            <button
              key={condition}
              type="button"
              className={`button ${index || experiment.remaining === 0 ? 'button-secondary' : ''}`}
              onClick={() => addToExperiment(experiment, condition)}
            >
              Start: {nameOf(condition)}
            </button>
          ))}
        <button type="button" className="button button-quiet" onClick={() => setFinished(!finished)}>
          {finished ? 'Reopen' : 'Finish'}
        </button>
        <button type="button" className="button button-quiet text-danger" onClick={() => setDeleting(true)}>
          Delete
        </button>
      </div>
      {deleting && (
        <ConfirmDialog
          title="Delete this experiment?"
          confirmLabel="Delete experiment"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await api.delete(`/experiments/${id}`);
            onChanged();
          }}
        >
          “{title}” and its result will be deleted. The readings stay in your log.
        </ConfirmDialog>
      )}
    </section>
  );
}

/** Why a new try cannot start now, or null. */
function blockedReason(experiments, readings, now) {
  if (experiments.some(({ trials }) => trials.some(({ state }) => state === 'waiting'))) return 'Finish the try you have started first.';
  // A reading from just before the meal can be the first check too.
  const isOpen = (slot) => slot && !readings.some((reading) => reading.slot === slot);
  const recent = readings.some((reading) => minutesBetween(reading, now) <= 120 && isOpen(nextSlot(reading.slot)));
  if (freeMeals(readings).length > 0 || recent) return null;
  return 'A try needs the readings before and after one meal. Today has no meal left with both free, so start on another day.';
}

export function ExperimentsPage() {
  const now = useNow();
  const { refresh } = useEditor();
  const source = useApi('/experiments', now.date);
  const daily = useApi('/reports/daily', now.date);
  const [creating, setCreating] = useState(false);
  const create = (
    <button type="button" className="button" onClick={() => setCreating(true)}>
      <Plus aria-hidden="true" />
      New experiment
    </button>
  );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Experiments</h1>
          <p className="muted">Find out what food and activity do to you, not to the average person.</p>
        </div>
        {source.data?.experiments.length > 0 && create}
      </div>
      <Loadable source={source} height={400}>
        {({ experiments }) => {
          const waiting = experiments.flatMap((experiment) =>
            experiment.trials.filter(({ state }) => state === 'waiting').map((trial) => ({ experiment, trial })),
          );
          const blocked = blockedReason(experiments, daily.data?.report.readings ?? [], now);
          return (
            <>
              {waiting.map((item) => (
                <WaitingTry key={item.trial.id} {...item} />
              ))}
              {experiments.length === 0 && (
                <section className="card" aria-labelledby="how-heading">
                  <h2 id="how-heading">How it works</h2>
                  <HowItWorks />
                  {create}
                </section>
              )}
              {experiments.length > 0 && (
                <div className="experiments">
                  {experiments.map((experiment) => (
                    <Experiment key={experiment.id} experiment={experiment} blocked={blocked} onChanged={refresh} />
                  ))}
                </div>
              )}
            </>
          );
        }}
      </Loadable>
      {creating && <ExperimentDialog onClose={() => setCreating(false)} onCreated={refresh} />}
    </>
  );
}
