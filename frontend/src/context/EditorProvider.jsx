import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { DeleteReadingDialog } from '../components/DeleteReadingDialog.jsx';
import { ReadingDialog } from '../components/ReadingDialog.jsx';
import { useConnected } from '../hooks/useConnection.js';
import { api } from '../lib/api.js';
import { flushOutbox, outbox } from '../lib/device.js';
import { useAuth } from './auth.js';
import { EditorContext } from './editor.js';

const RETRY_MS = 15_000;

/** Sends readings kept on the device as soon as the server answers again. */
function useSync(userId, onChanged) {
  const connected = useConnected();
  const wasConnected = useRef(connected);

  useEffect(() => {
    const sync = async () => {
      const sent = await flushOutbox(userId);
      if (sent > 0) {
        toast.success(sent === 1 ? '1 reading from this device is now saved' : `${sent} readings from this device are now saved`);
        onChanged();
      }
    };
    const check = () => {
      if (outbox.list(userId).some((entry) => !entry.problem)) sync();
      else if (!connected) api.get('/auth/me').catch(() => {}); // only to notice when the server is back
    };
    check();
    // Pages that failed while offline load again.
    if (connected && !wasConnected.current) onChanged();
    wasConnected.current = connected;

    const timer = setInterval(check, RETRY_MS);
    window.addEventListener('online', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', check);
    };
  }, [userId, connected, onChanged]);
}

export function EditorProvider({ children }) {
  const { user } = useAuth();
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(null); // { action: 'save' | 'delete', reading?, defaults?, waiting?, trial? }
  const refresh = useCallback(() => setVersion((count) => count + 1), []);
  useSync(user.id, refresh);

  const value = useMemo(
    () => ({
      version,
      refresh,
      /** `defaults` may set date, time and context. */
      add: (defaults) => setOpen({ action: 'save', defaults }),
      edit: (reading) => setOpen({ action: 'save', reading }),
      remove: (reading) => setOpen({ action: 'delete', reading }),
      /** Corrects a reading that only this device has. */
      editWaiting: (waiting) => setOpen({ action: 'save', waiting }),
      /** The first check of a try, or with `waiting` (a trial) the second one. */
      addToExperiment: (experiment, condition, waiting) => setOpen({ action: 'save', trial: { experiment, condition, waiting } }),
    }),
    [version, refresh],
  );
  const onClose = () => setOpen(null);

  return (
    <EditorContext value={value}>
      {children}
      {open?.action === 'save' && (
        <ReadingDialog key={open.reading?.id ?? open.waiting?.clientId ?? 'new'} reading={open.reading} defaults={open.defaults} waiting={open.waiting} trial={open.trial} onClose={onClose} onSaved={refresh} />
      )}
      {open?.action === 'delete' && <DeleteReadingDialog reading={open.reading} onClose={onClose} onDeleted={refresh} />}
    </EditorContext>
  );
}
