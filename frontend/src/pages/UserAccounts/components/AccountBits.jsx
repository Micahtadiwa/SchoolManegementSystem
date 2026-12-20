import { useEffect, useState } from 'react';
import { Power, PowerOff } from 'lucide-react';
import { userAccountService } from '../../../services/userAccountService.js';
import Badge from '../../../components/common/Badge.jsx';
import ConfirmationModal from '../../../components/common/ConfirmationModal.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import Input from '../../../components/common/Input.jsx';
import styles from './AccountBits.module.css';

/** Account status: green = active, red = inactive (disabled by an administrator). */
export function AccountStatusBadge({ account }) {
  return account.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge tone="error" dot>Inactive</Badge>;
}

/** Sign-in activity, shown apart from the status: never signed in is not "inactive". */
export function LoginNote({ account }) {
  if (!account.lastLoginAt) return <Badge tone="neutral">Never logged in</Badge>;
  return null;
}

/**
 * Confirms activating or deactivating one account (the API is the check).
 * Deactivating needs the user's name and account type in view and accepts an
 * optional reason; it signs them out everywhere but keeps all their records.
 */
export function AccountStatusModal({ account, open, onClose, onDone }) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open, account?.id]);
  if (!account) return null;
  const activating = !account.isActive;

  return (
    <ConfirmationModal
      open={open}
      onClose={onClose}
      title={activating ? 'Activate this account?' : 'Deactivate this account?'}
      tone={activating ? 'primary' : 'danger'}
      icon={activating ? Power : PowerOff}
      confirmLabel={activating ? 'Activate account' : 'Deactivate account'}
      busyLabel={activating ? 'Activating…' : 'Deactivating…'}
      onConfirm={async () => {
        const result = await userAccountService.setStatus(account.id, { isActive: activating, reason });
        onDone(result);
      }}
    >
      <div className={styles.stack}>
        <DetailList
          items={[
            { label: 'Name', value: account.fullName },
            { label: 'Account type', value: account.roleLabel },
            { label: 'Username', value: account.username ?? account.email },
          ]}
        />
        {activating ? (
          <p>They will be able to sign in again with their existing password. Active accounts (except parents) count toward the school's monthly subscription.</p>
        ) : (
          <>
            <p>
              {account.fullName} will be signed out everywhere and won't be able to sign in until the account is activated again.
              Their school records (profile, classes, attendance, results, fees) are kept.
            </p>
            <Input label="Reason" value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} hint="Optional. Saved in the account history." />
          </>
        )}
      </div>
    </ConfirmationModal>
  );
}
