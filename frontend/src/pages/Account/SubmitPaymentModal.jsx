import { useState } from 'react';
import { PAYMENT_METHODS, formatMoney, toCents } from '@smc/shared';
import { PAYMENT_METHOD_LABELS } from '../../utils/status.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { todayIso } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Input from '../../components/common/Input.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import styles from './SchoolAccountPage.module.css';

/**
 * A school admin tells the platform it has paid. The payment stays "awaiting
 * verification" until a platform administrator checks it; nothing is
 * activated by submitting it.
 */
export default function SubmitPaymentModal({ open, onClose, subscription, balanceCents, onSubmit }) {
  const currency = subscription?.currency ?? 'USD';
  const initial = () => ({
    amount: balanceCents > 0 ? (balanceCents / 100).toFixed(2) : '',
    method: 'bank_transfer',
    reference: '',
    paidAt: todayIso(),
    proofUrl: '',
    note: '',
  });
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const bind = (key) => ({
    value: form[key],
    error: errors[key],
    onChange: (e) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
    },
  });

  const close = () => {
    if (busy) return;
    setForm(initial());
    setErrors({});
    setError('');
    onClose();
  };

  async function submit(e) {
    e.preventDefault();
    setError('');
    const amountCents = toCents(form.amount);
    if (!amountCents || amountCents <= 0) {
      setErrors({ amount: 'Enter the amount you paid, e.g. 150.00' });
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        subscriptionId: subscription.id,
        amountCents,
        method: form.method,
        reference: form.reference,
        paidAt: form.paidAt,
        proofUrl: form.proofUrl,
        note: form.note,
      });
      setBusy(false);
      setForm(initial());
      onClose();
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      if (fe.amountCents) fe.amount = fe.amountCents;
      setErrors(fe);
      setError(Object.keys(fe).length ? '' : err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Submit a payment"
      description={
        subscription &&
        `${subscription.plan?.name ?? 'Subscription'} · ${formatMoney(subscription.amountCents, currency)} due` +
          (balanceCents !== subscription.amountCents ? ` · ${formatMoney(Math.max(balanceCents, 0), currency)} still to pay` : '')
      }
      footer={
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="submit-payment-form" loading={busy} loadingText="Submitting…">
            Submit payment
          </Button>
        </>
      }
    >
      <form id="submit-payment-form" className={styles.modalForm} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.two}>
          <Input label={`Amount paid (${currency})`} inputMode="decimal" required {...bind('amount')} />
          <Input label="Date paid" type="date" required max={todayIso()} {...bind('paidAt')} />
        </div>
        <div className={styles.two}>
          <Select
            label="Method"
            required
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
            {...bind('method')}
          />
          <Input label="Payment reference" required maxLength={100} hint="Bank or mobile-money transaction ID" {...bind('reference')} />
        </div>
        <Input label="Proof of payment link" type="url" hint="Optional link to a receipt (https://…)" {...bind('proofUrl')} />
        <Input label="Note" as="textarea" maxLength={500} {...bind('note')} />
      </form>
    </Modal>
  );
}
