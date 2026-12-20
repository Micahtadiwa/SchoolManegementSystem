import { useState } from 'react';
import Button from './Button.jsx';
import Modal from './Modal.jsx';
import Notification from './Notification.jsx';

/**
 * "Are you sure?" dialog. `onConfirm` may return a promise: the button shows
 * a spinner while it runs and an error stays in the dialog if it fails.
 * tone: 'danger' (red button) or 'primary'.
 */
export default function ConfirmationModal({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel = 'Confirm',
  busyLabel = 'Working…',
  tone = 'danger',
  icon,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
          <Button variant={tone} icon={icon} onClick={confirm} loading={busy} loadingText={busyLabel}>{confirmLabel}</Button>
        </>
      }
    >
      {error && <Notification type="error">{error}</Notification>}
      {children}
    </Modal>
  );
}
