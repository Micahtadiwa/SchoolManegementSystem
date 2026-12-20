import { useState } from 'react';
import Button from './Button.jsx';
import Input from './Input.jsx';
import Modal from './Modal.jsx';
import Notification from './Notification.jsx';
import styles from './ReasonModal.module.css';

/**
 * Confirmation dialog that can ask for a reason (reject, suspend …).
 * `onConfirm(reason)` returns a promise; API errors are shown in the dialog.
 * With `requireReason={false}` it's a plain confirmation.
 */
export default function ReasonModal({
  open,
  onClose,
  title,
  description,
  confirmLabel = 'Confirm',
  variant = 'danger',
  requireReason = true,
  reasonLabel = 'Reason',
  reasonHint,
  onConfirm,
  children,
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setReason('');
    setError('');
    setFieldError('');
    onClose();
  };

  async function submit(e) {
    e.preventDefault();
    if (requireReason && !reason.trim()) {
      setFieldError('Give a reason');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onConfirm(requireReason ? reason.trim() : undefined);
      setReason('');
      setBusy(false);
      onClose();
    } catch (err) {
      setError(err.details?.fieldErrors?.reason?.[0] ?? err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant={variant} type="submit" form="reason-modal-form" loading={busy}>{confirmLabel}</Button>
        </>
      }
    >
      <form id="reason-modal-form" onSubmit={submit} noValidate className={styles.form}>
        {error && <Notification type="error">{error}</Notification>}
        {children}
        {requireReason && (
          <Input
            as="textarea"
            label={reasonLabel}
            required
            maxLength={500}
            hint={reasonHint}
            value={reason}
            error={fieldError}
            onChange={(e) => {
              setReason(e.target.value);
              setFieldError('');
            }}
          />
        )}
      </form>
    </Modal>
  );
}
