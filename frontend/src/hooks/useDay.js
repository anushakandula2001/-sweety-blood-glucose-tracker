import { useAuth } from '../context/auth.js';
import { loadToday } from '../lib/device.js';
import { useApi } from './useApi.js';
import { useOutbox } from './useConnection.js';
import { useNow } from './useNow.js';

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

/**
 * The readings of one day for the form, with those still waiting on this device, or null while
 * unknown. Today is known at once from the copy on the device. A null date loads nothing.
 */
export function useDay(date) {
  const { user } = useAuth();
  const today = useNow().date;
  const wanted = isDate(date) && date <= today;
  const { data } = useApi(wanted ? `/reports/daily${date === today ? '' : `?date=${date}`}` : null);
  const waiting = useOutbox(user.id);
  if (!wanted) return null;
  const kept = date === today ? loadToday(user.id, date) : [];
  const saved = data?.report.from === date ? data.report.readings : kept.length > 0 ? kept : null;
  const unsent = waiting.filter(({ body, problem }) => !problem && body.date === date).map(({ body }) => ({ ...body, id: body.clientId, waiting: body }));
  return saved && [...saved, ...unsent].sort((a, b) => a.time.localeCompare(b.time));
}
