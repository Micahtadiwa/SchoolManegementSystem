import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, History, KeyRound, Power, PowerOff, UserPlus, UserRound } from 'lucide-react';
import { ACCOUNT_STATUS_SOURCE_LABELS, PASSWORD_RESET_SOURCE_LABELS, PASSWORD_RESET_STATUS_LABELS } from '@smc/shared';
import { userAccountService } from '../../services/userAccountService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import { AccountStatusBadge, AccountStatusModal, LoginNote } from './components/AccountBits.jsx';
import styles from './UserAccounts.module.css';

const OWNER_LABELS = { staff: 'Staff profile', student: 'Student profile', guardian: 'Guardian profile' };

function ActivityItem({ item }) {
  const config = {
    activated: { icon: Power, cls: styles.dotOn, title: 'Account activated' },
    deactivated: { icon: PowerOff, cls: styles.dotOff, title: 'Account deactivated' },
    password_reset: { icon: KeyRound, cls: '', title: 'Password reset' },
    created: { icon: UserPlus, cls: '', title: 'Account created' },
  }[item.type];
  const Icon = config.icon;
  const where = item.type === 'password_reset' ? PASSWORD_RESET_SOURCE_LABELS[item.source] : ACCOUNT_STATUS_SOURCE_LABELS[item.source];
  return (
    <li>
      <span className={`${styles.dot} ${config.cls}`}><Icon size={16} aria-hidden="true" /></span>
      <span className={styles.event}>
        <strong>{config.title}</strong>
        <span className={styles.muted}>
          {formatDateTime(item.at)}
          {item.by ? ` · by ${item.by}` : ''}
          {where ? ` · ${where}` : ''}
        </span>
        {item.reason && <span className={styles.muted}>Reason: {item.reason}</span>}
        {item.status && <span className={styles.muted}>{PASSWORD_RESET_STATUS_LABELS[item.status]}</span>}
      </span>
    </li>
  );
}

/** One account: details, status, sign-in activity and history, with the account actions. */
export default function UserAccountDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [reloadKey, setReloadKey] = useState(0);
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState(null);
  const detail = useAsync(() => userAccountService.get(id), `${id}|${reloadKey}`);

  if (detail.error) {
    return (
      <div className={styles.page}>
        <Button className={styles.back} variant="ghost" icon={ArrowLeft} to="/user-accounts">All accounts</Button>
        <EmptyState icon={UserRound} tone="accent" title={detail.error.status === 404 ? 'Account not found' : "Couldn't load this account"}>
          {detail.error.message}
        </EmptyState>
      </div>
    );
  }
  if (!detail.data) return <LoadingSpinner block label="Loading account…" />;

  const { account: a, activity } = detail.data;
  const last = a.lastStatusChange;

  return (
    <div className={styles.page}>
      <Button className={styles.back} variant="ghost" icon={ArrowLeft} to="/user-accounts">All accounts</Button>
      <PageHeader
        icon={UserRound}
        eyebrow={`${a.roleLabel} account`}
        title={`${a.fullName}${a.isSelf ? ' (you)' : ''}`}
        actions={
          <div className={styles.actions}>
            <Button icon={KeyRound} disabled={a.isSelf} onClick={() => navigate(`/password-resets?user=${encodeURIComponent(a.id)}`)}>Reset password</Button>
            {a.isActive ? (
              <Button variant="danger" icon={PowerOff} disabled={a.isSelf} onClick={() => setChanging(true)}>Deactivate</Button>
            ) : (
              <Button variant="primary" icon={Power} onClick={() => setChanging(true)}>Activate</Button>
            )}
          </div>
        }
      />
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
      {a.isSelf && <Notification type="info">This is your own account: you can't deactivate it or reset its password here. Use “Change password” in your profile menu.</Notification>}
      {!a.isActive && a.owner?.archived && (
        <Notification type="warning">
          This person is archived. Restore them on their <Link to={a.owner.path}>{OWNER_LABELS[a.owner.kind].toLowerCase()}</Link> before activating the account.
        </Notification>
      )}

      <div className={styles.columns}>
        <Card title="Account information" icon={UserRound}>
          <DetailList
            columns={2}
            items={[
              { label: 'Account status', value: <span className={styles.badges}><AccountStatusBadge account={a} /></span> },
              { label: 'Account type', value: a.roleLabel },
              { label: 'Username', value: a.username ?? 'None (signs in with email)' },
              { label: 'Email', value: a.email },
              { label: 'Phone', value: a.phone },
              { label: 'Class or department', value: a.placement },
              { label: a.role === 'student' ? 'Admission number' : 'Staff number', value: a.reference },
              { label: 'Profile', value: a.owner && <Link to={a.owner.path}>{OWNER_LABELS[a.owner.kind]}</Link> },
              { label: 'Password', value: a.mustChangePassword ? 'Must be changed at next sign-in' : 'Set by the user. Never shown.' },
            ]}
          />
        </Card>
        <Card title="Account activity" icon={History}>
          <DetailList
            items={[
              { label: 'Last successful login', value: a.lastLoginAt ? formatDateTime(a.lastLoginAt) : <LoginNote account={a} /> },
              { label: 'Account created', value: formatDate(a.createdAt) },
              {
                label: 'Last status change',
                value: last ? `${last.isActive ? 'Activated' : 'Deactivated'} ${formatDateTime(last.at)}` : 'No change recorded since the account was created',
              },
              { label: last?.isActive === false ? 'Deactivated by' : 'Changed by', value: last?.by ?? (last ? 'Unknown' : null) },
            ]}
          />
        </Card>
      </div>

      <Card title="Account history" subtitle="Status changes and password resets, newest first" icon={History}>
        <ul className={styles.timeline}>
          {activity.map((item) => <ActivityItem key={item.id} item={item} />)}
        </ul>
      </Card>

      <AccountStatusModal
        account={changing ? a : null}
        open={changing}
        onClose={() => setChanging(false)}
        onDone={({ account }) => {
          setChanging(false);
          setReloadKey((k) => k + 1);
          setNotice({
            type: 'success',
            text: account.isActive ? 'Account activated. They can sign in with their existing password.' : 'Account deactivated and signed out everywhere.',
          });
        }}
      />
    </div>
  );
}
