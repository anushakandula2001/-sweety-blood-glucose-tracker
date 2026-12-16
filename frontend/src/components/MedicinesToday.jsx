import { Pill } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useApi } from '../hooks/useApi.js';
import { api } from '../lib/api.js';
import { momentLabel } from '../lib/words.js';

/** A tick for each medicine taken today. Shows nothing until the patient has listed one. */
export function MedicinesToday({ date }) {
  const { data } = useApi('/medications', date);
  const [changes, setChanges] = useState({}); // ticks made here, by date and id
  if (!data?.medications.length) return null;

  async function tick({ id }, taken) {
    const key = `${date} ${id}`;
    setChanges((current) => ({ ...current, [key]: taken }));
    try {
      await api.put(`/medications/${id}/ticks/${date}`, { taken });
    } catch (error) {
      setChanges((current) => ({ ...current, [key]: !taken }));
      toast.error(`Not saved. ${error.message}`);
    }
  }

  return (
    <section className="card" aria-labelledby="medicines-heading">
      <div className="card-head">
        <h2 id="medicines-heading"><Pill aria-hidden="true" />Medicines today</h2>
        <Link to="/settings#medicines">Change list</Link>
      </div>
      <ul className="ticks">
        {data.medications.map((medicine) => (
          <li key={medicine.id}>
            <label>
              <input
                type="checkbox"
                checked={changes[`${date} ${medicine.id}`] ?? medicine.taken}
                onChange={(event) => tick(medicine, event.target.checked)}
              />
              <span>
                <strong>{medicine.name}</strong> <span className="muted">{momentLabel(medicine.moment)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
