import { useState } from 'react';
import { Alert } from './Alert.jsx';
import { Dialog } from './Dialog.jsx';

/** Asks before something is removed. `onConfirm` may reject; the message is then shown. */
export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onClose }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }
  return (
    <Dialog title={title} onClose={onClose}>
      {error && <Alert>{error}</Alert>}
      <p>{children}</p>
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button button-danger" onClick={confirm} disabled={busy}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
