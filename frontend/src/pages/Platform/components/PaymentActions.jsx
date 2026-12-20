import { useState } from 'react';
import { BadgeCheck, CircleX } from 'lucide-react';
import { platformService } from '../../../services/platformService.js';
import { formatCents } from '../../../utils/format.js';
import { PAYMENT_METHOD_LABELS } from '../../../utils/status.js';
import Button from '../../../components/common/Button.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import ReasonModal from '../../../components/common/ReasonModal.jsx';
import styles from '../Platform.module.css';

/**
 * Verify / reject buttons for one subscription payment that is still pending.
 * Verifying a renewal of an approved school activates it once fully paid; a
 * NEW school still has to be approved separately (the API decides).
 */
export default function PaymentActions({ payment, schoolName, onDone }) {
  const [action, setAction] = useState(null);
  if (payment.status !== 'pending') return null;

  const summary = (
    <DetailList
      columns={2}
      items={[
        { label: 'School', value: schoolName ?? payment.school?.name },
        { label: 'Amount', value: formatCents(payment.amountCents, payment.currency) },
        { label: 'Reference', value: payment.reference },
        { label: 'Method', value: PAYMENT_METHOD_LABELS[payment.method] ?? payment.method },
      ]}
    />
  );

  return (
    <>
      <span className={styles.rowActions}>
        <Button size="sm" variant="primary" icon={BadgeCheck} onClick={() => setAction('verify')}>Verify</Button>
        <Button size="sm" icon={CircleX} onClick={() => setAction('reject')}>Reject</Button>
      </span>
      <ReasonModal
        open={action === 'verify'}
        onClose={() => setAction(null)}
        title="Verify this payment?"
        description="Only verify after you have seen the money arrive with this reference."
        confirmLabel="Verify payment"
        variant="primary"
        requireReason={false}
        onConfirm={async () => onDone?.(await platformService.payments.verify(payment.id))}
      >
        {summary}
      </ReasonModal>
      <ReasonModal
        open={action === 'reject'}
        onClose={() => setAction(null)}
        title="Reject this payment?"
        description="The school will see the reason and can submit the payment again."
        confirmLabel="Reject payment"
        reasonHint="e.g. reference not found, amount does not match"
        onConfirm={async (reason) => onDone?.(await platformService.payments.reject(payment.id, reason))}
      >
        {summary}
      </ReasonModal>
    </>
  );
}
