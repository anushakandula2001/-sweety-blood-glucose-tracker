import { Apple, CalendarPlus, Lightbulb, Timer } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useEditor } from '../context/editor.js';
import { useApi } from '../hooks/useApi.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { useNow } from '../hooks/useNow.js';
import { api } from '../lib/api.js';
import { addMinutes, formatTime, minutesBetween } from '../lib/dates.js';
import { download } from '../lib/download.js';
import { MAX_PER_DAY } from '../lib/glucose.js';
import { checkCalendar } from '../lib/plan.js';
import { gapText, untilText } from '../lib/words.js';
import { ConfirmDialog } from './ConfirmDialog.jsx';

// Keep in step with backend/src/services/experiments.js.
const EARLIEST = 60;
const DUE = 120;
const LATEST = 240;

/** The second check of a try that is under way. */
export function WaitingTry({ experiment, trial }) {
  const { addToExperiment, refresh } = useEditor();
  const { show, unit } = useGlucose();
  const now = useNow();
  const [cancelling, setCancelling] = useState(false);
  const elapsed = minutesBetween(trial.before, now);
  const due = addMinutes(trial.before, DUE);
  const name = trial.condition === 'b' ? experiment.conditionB : experiment.conditionA;
  return (
    <section className="card next-step" aria-labelledby="waiting-heading">
      <Timer aria-hidden="true" />
      <div>
        <h2 id="waiting-heading">
          {elapsed >= DUE ? 'Time for your second check' : `Second check at ${formatTime(due.time)}, ${untilText(DUE - elapsed)}`}
        </h2>
        <p>
          {name}. You started at {formatTime(trial.before.time)} with {show(trial.before.value)} {unit}.{' '}
          {elapsed >= DUE
            ? `You can record it until ${formatTime(addMinutes(trial.before, LATEST).time)}.`
            : 'Keep one of today’s readings free for it.'}
        </p>
        <div className="button-group">
          {elapsed >= EARLIEST && (
            <button type="button" className={`button ${elapsed >= DUE ? '' : 'button-secondary'}`} onClick={() => addToExperiment(experiment, trial.condition, trial)}>
              Record second check
            </button>
          )}
          {elapsed < DUE && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => download('sweety-second-check.ics', checkCalendar(due, name), 'text/calendar')}
            >
              <CalendarPlus aria-hidden="true" />
              Remind me
            </button>
          )}
          <button type="button" className="button button-quiet" onClick={() => setCancelling(true)}>
            Cancel this try
          </button>
        </div>
      </div>
      {cancelling && (
        <ConfirmDialog
          title="Cancel this try?"
          confirmLabel="Cancel the try"
          onClose={() => setCancelling(false)}
          onConfirm={async () => {
            await api.delete(`/experiments/${experiment.id}/trials/${trial.id}`);
            refresh();
          }}
        >
          Your first reading stays in your log.
        </ConfirmDialog>
      )}
    </section>
  );
}

/** One suggestion for the strip that would teach the most next. It is an extra, so it stays silent if it cannot load. */
export function NextStep({ plan }) {
  const { add, addToExperiment } = useEditor();
  const now = useNow();
  // Every hour too, because a waiting try runs out.
  const { data } = useApi('/experiments/next', `${now.date} ${now.time.slice(0, 2)}`);
  const next = data?.next;
  if (!next) return null;
  if (next.type === 'waiting') return <WaitingTry experiment={next.experiment} trial={next.trial} />;

  if (next.type === 'continue') {
    const { experiment, condition } = next;
    return (
      <section className="card next-step" aria-labelledby="next-heading">
        <Apple aria-hidden="true" />
        <div>
          <h2 id="next-heading">{experiment.title}</h2>
          <p>
            {experiment.remaining === 1 ? 'One more try' : `${experiment.remaining} more tries`} to your answer. Next:{' '}
            {condition === 'b' ? experiment.conditionB : experiment.conditionA}.
          </p>
          <div className="button-group">
            <button type="button" className="button button-secondary" onClick={() => addToExperiment(experiment, condition)}>
              I am about to eat
            </button>
            <Link className="button button-quiet" to="/experiments">
              See results
            </Link>
          </div>
        </div>
      </section>
    );
  }
  if (next.type === 'gap') {
    const planned = plan.some((check) => check.context === next.context) || plan.length >= MAX_PER_DAY;
    return (
      <section className="card next-step" aria-labelledby="next-heading">
        <Lightbulb aria-hidden="true" />
        <div>
          <h2 id="next-heading">Your next strip could teach you most {gapText(next.context)}</h2>
          <p>
            You have {next.count === 0 ? 'no readings' : next.count === 1 ? 'only 1 reading' : `only ${next.count} readings`} from then in the last{' '}
            {next.days} days. Keep any checks your care team asked for.
          </p>
          <div className="button-group">
            <button type="button" className="button button-secondary" onClick={() => add({ context: next.context })}>
              Record one now
            </button>
            {!planned && (
              <Link className="button button-quiet" to="/settings">
                Add it to my plan
              </Link>
            )}
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="card next-step" aria-labelledby="next-heading">
      <Apple aria-hidden="true" />
      <div>
        <h2 id="next-heading">What does rice do to you?</h2>
        <p>Or bread, fruit, or a walk after dinner. Two checks around a meal, repeated a few times, give you your own answer.</p>
        <Link className="button button-secondary" to="/experiments">
          Try an experiment
        </Link>
      </div>
    </section>
  );
}
