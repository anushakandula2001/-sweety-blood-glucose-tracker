import { useState } from 'react';
import { toast } from 'sonner';
import { useGlucose } from '../hooks/useGlucose.js';
import { api } from '../lib/api.js';
import { formatDate, formatTime } from '../lib/dates.js';
import { Alert } from './Alert.jsx';
import { Dialog } from './Dialog.jsx';

export function DeleteReadingDialog({ reading, onClose, onDeleted }) {
  const { show, unit } = useGlucose();
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    setDeleting(true);
    try {
      await api.delete(`/readings/${reading.id}`);
    } catch (failure) {
      // 404 means it is already gone, for example deleted on another device.
      if (failure.status !== 404) {
        setError(failure.message);
        setDeleting(false);
        return;
      }
    }
    onDeleted();
    onClose();
    toast.success('Reading deleted');
  }

  return (
    <Dialog title="Delete this reading?" onClose={onClose}>
      {error && <Alert>{error}</Alert>}
      <p>
        {show(reading.value)} {unit} on {formatDate(reading.date)} at {formatTime(reading.time)}. This cannot be undone.
      </p>
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button button-danger" onClick={remove} disabled={deleting}>
          {deleting ? 'Deleting…' : 'Delete reading'}
        </button>
      </div>
    </Dialog>
  );
}
