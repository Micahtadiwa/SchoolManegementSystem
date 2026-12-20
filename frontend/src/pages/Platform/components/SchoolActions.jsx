import { useState } from 'react';
import { Ban, BadgeCheck, CircleX, PlayCircle } from 'lucide-react';
import { platformService } from '../../../services/platformService.js';
import { formatCents } from '../../../utils/format.js';
import Button from '../../../components/common/Button.jsx';
import ReasonModal from '../../../components/common/ReasonModal.jsx';
import styles from '../Platform.module.css';

/**
 * Approve / reject / suspend / reactivate buttons for one school, showing only
 * the actions its current state allows. The API re-checks every rule (and
 * returns 409 if another admin acted first); errors are shown in the dialog.
 * `currency` is used to explain a PAYMENT_NOT_VERIFIED refusal.
 */
export default function SchoolActions({ school, currency, onDone, size = 'md' }) {
  const [action, setAction] = useState(null);
  const close = () => setAction(null);

  const pending = school.approvalStatus === 'pending';
  const canSuspend = school.status === 'active';
  const canReactivate = school.status === 'suspended' && school.approvalStatus === 'approved';

  const run = async (fn) => {
    const updated = await fn();
    onDone?.(updated);
  };

  const approve = () =>
    run(async () => {
      try {
        return await platformService.schools.approve(school.id);
      } catch (err) {
        if (err.code === 'PAYMENT_NOT_VERIFIED' && err.details) {
          const { amountDueCents, verifiedCents } = err.details;
          throw new Error(
            `The registration payment hasn't been verified in full yet: ${formatCents(verifiedCents, currency)} of ` +
              `${formatCents(amountDueCents, currency)} verified. Verify the school's payment first.`,
          );
        }
        throw err;
      }
    });

  return (
    <>
      <div className={styles.rowActions}>
        {pending && (
          <>
            <Button size={size} variant="primary" icon={BadgeCheck} onClick={() => setAction('approve')}>Approve</Button>
            <Button size={size} icon={CircleX} onClick={() => setAction('reject')}>Reject</Button>
          </>
        )}
        {canSuspend && <Button size={size} icon={Ban} onClick={() => setAction('suspend')}>Suspend</Button>}
        {canReactivate && <Button size={size} variant="primary" icon={PlayCircle} onClick={() => setAction('reactivate')}>Activate</Button>}
      </div>

      <ReasonModal
        open={action === 'approve'}
        onClose={close}
        title={`Approve ${school.name}?`}
        description="The school becomes active today. If it chose the free trial, the trial starts now; if it chose to pay its first month, that payment must already be verified."
        confirmLabel="Approve school"
        variant="primary"
        requireReason={false}
        onConfirm={approve}
      />
      <ReasonModal
        open={action === 'reject'}
        onClose={close}
        title={`Reject ${school.name}?`}
        description="The registration is refused and its pending subscription cancelled. The school's admin will see the reason."
        confirmLabel="Reject registration"
        reasonHint="Shown to the school"
        onConfirm={(reason) => run(() => platformService.schools.reject(school.id, reason))}
      />
      <ReasonModal
        open={action === 'suspend'}
        onClose={close}
        title={`Suspend ${school.name}?`}
        description="Nobody at the school can use the system until it is activated again. Its admin can still sign in to see why and pay."
        confirmLabel="Suspend school"
        reasonHint="Shown to the school"
        onConfirm={(reason) => run(() => platformService.schools.suspend(school.id, reason))}
      />
      <ReasonModal
        open={action === 'reactivate'}
        onClose={close}
        title={`Activate ${school.name} again?`}
        description="Everyone at the school can sign in and use the system again (as long as its subscription is current)."
        confirmLabel="Activate school"
        variant="primary"
        requireReason={false}
        onConfirm={() => run(() => platformService.schools.reactivate(school.id))}
      />
    </>
  );
}
