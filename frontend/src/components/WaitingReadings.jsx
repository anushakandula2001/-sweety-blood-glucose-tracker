import { CloudOff } from 'lucide-react';
import { useAuth } from '../context/auth.js';
import { useEditor } from '../context/editor.js';
import { useOutbox } from '../hooks/useConnection.js';
import { useGlucose } from '../hooks/useGlucose.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { outbox } from '../lib/device.js';

/** Readings the server refused after they were kept offline. The patient decides; nothing disappears on its own. */
export function RefusedReadings() {
  const { user } = useAuth();
  const { editWaiting } = useEditor();
  const { show, unit } = useGlucose();
  const refused = useOutbox(user.id).filter((entry) => entry.problem);
  if (refused.length === 0) return null;
  return (
    <section className="card" aria-labelledby="refused-heading">
      <h2 id="refused-heading">Only on this device</h2>
      <ul className="rows">
        {refused.map(({ body, problem }) => (
          <li key={body.clientId}>
            <CloudOff aria-hidden="true" />
            <p>
              <strong>
                {show(body.value)} {unit}
              </strong>{' '}
              on {formatDate(body.date)} at {formatTime(body.time)} could not be saved to your account. {problem}
            </p>
            <div className="button-group">
              <button type="button" className="button button-secondary" onClick={() => editWaiting(body)}>
                Change and save
              </button>
              <button type="button" className="button button-quiet text-danger" onClick={() => outbox.remove(user.id, body.clientId)}>
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
