import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCircle2, Clock, History, KeyRound, Search, UserRound, Users } from 'lucide-react';
import {
  PASSWORD_RESET_METHOD_LABELS,
  PASSWORD_RESET_SOURCE_LABELS,
  PASSWORD_RESET_STATUSES,
  PASSWORD_RESET_STATUS_LABELS,
  PASSWORD_RESET_STATUS_TONES,
  ROLES,
  ROLE_LABELS,
} from '@smc/shared';
import { passwordResetService } from '../../services/passwordResetService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDateTime } from '../../utils/format.js';
import { useDebounced } from '../Fees/useFees.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import ResetPasswordModal from './components/ResetPasswordModal.jsx';
import styles from './PasswordResetsPage.module.css';

const ROLE_OPTIONS = Object.values(ROLES).map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const STATUS_OPTIONS = PASSWORD_RESET_STATUSES.map((s) => ({ value: s, label: PASSWORD_RESET_STATUS_LABELS[s] }));

function AccountBadges({ user }) {
  return (
    <span className={styles.badges}>
      {user.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge tone="neutral" dot>Deactivated</Badge>}
      {user.mustChangePassword && <Badge tone="accent">Must change password</Badge>}
    </span>
  );
}

const ResetStatus = ({ status }) => <Badge tone={PASSWORD_RESET_STATUS_TONES[status]}>{PASSWORD_RESET_STATUS_LABELS[status]}</Badge>;

/** Find a user: search box, category filter, results table. */
function UserSearch({ selectedId, onSelect }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const query = useDebounced(q.trim(), 300);
  const ready = query.length >= 2;
  const results = useAsync(
    () => (ready ? passwordResetService.searchUsers({ q: query, role, page }) : null),
    `${query}|${role}|${page}`,
  );

  const changeQ = (e) => { setQ(e.target.value); setPage(1); };
  const changeRole = (e) => { setRole(e.target.value); setPage(1); };

  return (
    <Card title="Find a user" subtitle="Search by name, surname, username, email, admission number or staff number" icon={Search}>
      <div className={styles.stack}>
        <div className={styles.filters}>
          <Input label="Search users" icon={Search} type="search" placeholder="e.g. Moyo, t.moyo, DE01-2026-0004" value={q} onChange={changeQ} autoComplete="off" />
          <Select label="Category" placeholder="All categories" options={ROLE_OPTIONS} value={role} onChange={changeRole} />
        </div>
        {!ready ? (
          <p className={styles.muted}>Type at least 2 characters to search.</p>
        ) : results.loading || (!results.error && !results.data) ? (
          // The first render after typing the 2nd character still holds the empty (null) result.
          <LoadingSpinner block label="Searching…" />
        ) : results.error ? (
          <Notification type="error">{results.error.message} <Button size="sm" variant="ghost" onClick={results.reload}>Try again</Button></Notification>
        ) : (
          <>
            <DataTable
              caption="Matching users"
              empty="No users match your search."
              rows={results.data.users}
              columns={[
                {
                  key: 'name', header: 'Full name', primary: true,
                  render: (u) => (
                    <span className={styles.person}>
                      <strong>{u.fullName}{u.isSelf ? ' (you)' : ''}</strong>
                      <span className={styles.muted}>{u.email}</span>
                    </span>
                  ),
                },
                { key: 'username', header: 'Username', render: (u) => u.username ?? '—' },
                { key: 'role', header: 'Category', render: (u) => u.roleLabel },
                { key: 'placement', header: 'Class or department', render: (u) => [u.placement, u.reference].filter(Boolean).join(' · ') || '—' },
                { key: 'status', header: 'Account status', render: (u) => <AccountBadges user={u} /> },
                {
                  key: 'action', header: <span className="sr-only">Action</span>, align: 'right',
                  render: (u) => (
                    <Button size="sm" variant={u.id === selectedId ? 'primary' : 'secondary'} onClick={() => onSelect(u.id)} aria-pressed={u.id === selectedId}>
                      {u.id === selectedId ? 'Selected' : 'Select'}
                    </Button>
                  ),
                },
              ]}
            />
            <Pagination page={results.data.page} pageSize={results.data.pageSize} total={results.data.total} onChange={setPage} />
          </>
        )}
      </div>
    </Card>
  );
}

/** The selected user's account, the Reset Password button and their latest resets. */
function SelectedUser({ id, reloadKey, onReset }) {
  const detail = useAsync(() => passwordResetService.getUser(id), `${id}|${reloadKey}`);
  if (detail.loading && !detail.data) return <Card title="Account details" icon={UserRound}><LoadingSpinner block label="Loading account…" /></Card>;
  if (detail.error) return <Notification type="error">{detail.error.message}</Notification>;
  const { user, resets } = detail.data;
  return (
    <Card
      title={user.fullName}
      subtitle={`${user.roleLabel} account`}
      icon={UserRound}
      actions={
        <Button variant="primary" icon={KeyRound} onClick={() => onReset(user)} disabled={user.isSelf}>Reset password</Button>
      }
    >
      <div className={styles.stack}>
        {user.isSelf && (
          <Notification type="info">You can't reset your own password here. Use “Change password” in your profile menu.</Notification>
        )}
        <DetailList
          columns={2}
          items={[
            { label: 'Username', value: user.username ?? 'None' },
            { label: 'Email', value: user.email },
            { label: 'Category', value: user.roleLabel },
            { label: 'Class or department', value: user.placement },
            { label: user.role === 'student' ? 'Admission number' : 'Staff number', value: user.reference },
            { label: 'Account status', value: <AccountBadges user={user} /> },
            { label: 'Last sign-in', value: user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Never signed in' },
            { label: 'Password', value: 'Hidden: stored encrypted and never shown.' },
          ]}
        />
        {resets.length > 0 && (
          <div>
            <h3 className={styles.subhead}>Latest resets</h3>
            <ul className={styles.mini}>
              {resets.map((r) => (
                <li key={r.id}>
                  <span>{formatDateTime(r.createdAt)} by {r.resetBy ?? 'unknown'}</span>
                  <ResetStatus status={r.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Every reset in the school, with filters and paging. */
function ResetHistory({ reloadKey }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const query = useDebounced(q.trim(), 300);
  const history = useAsync(() => passwordResetService.history({ q: query, status, page }), `${query}|${status}|${page}|${reloadKey}`);

  return (
    <>
      <div className={styles.stats}>
        <DashboardCard icon={Clock} tone="accent" label="Waiting for the user" value={history.data?.totals.pending ?? '—'} note="Reset, not yet signed in to choose their own password" loading={history.loading && !history.data} />
        <DashboardCard icon={CheckCircle2} tone="success" label="Password changed" value={history.data?.totals.completed ?? '—'} note="The user chose a new password after the reset" loading={history.loading && !history.data} />
      </div>
      <Card title="Password reset history" subtitle="Resets from this page and from staff, parent and student profiles. Passwords are never recorded." icon={History}>
        <div className={styles.stack}>
          <div className={styles.filters}>
            <Input label="Search history" icon={Search} type="search" placeholder="Search by user" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} autoComplete="off" />
            <Select label="Status" placeholder="All statuses" options={STATUS_OPTIONS} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
          {history.error ? (
            <Notification type="error">{history.error.message} <Button size="sm" variant="ghost" onClick={history.reload}>Try again</Button></Notification>
          ) : history.loading && !history.data ? (
            <LoadingSpinner block label="Loading history…" />
          ) : history.data.total === 0 && !query && !status ? (
            <EmptyState icon={History} compact title="No password resets yet">Resets you make will be listed here.</EmptyState>
          ) : (
            <>
              <DataTable
                caption="Password reset history"
                empty="No resets match these filters."
                rows={history.data.resets}
                columns={[
                  { key: 'user', header: 'User', primary: true, render: (r) => (r.user ? <span className={styles.person}><strong>{r.user.fullName}</strong><span className={styles.muted}>{r.user.username ?? r.user.email}</span></span> : 'Deleted account') },
                  { key: 'role', header: 'Account type', render: (r) => r.roleLabel },
                  { key: 'by', header: 'Reset by', render: (r) => r.resetBy ?? '—' },
                  { key: 'when', header: 'Date and time', render: (r) => formatDateTime(r.createdAt) },
                  { key: 'how', header: 'How', render: (r) => <span className={styles.person}><span>{PASSWORD_RESET_METHOD_LABELS[r.method]}</span><span className={styles.muted}>{PASSWORD_RESET_SOURCE_LABELS[r.source] ?? r.source}</span></span> },
                  { key: 'status', header: 'Status', render: (r) => <ResetStatus status={r.status} /> },
                ]}
              />
              <Pagination page={history.data.page} pageSize={history.data.pageSize} total={history.data.total} onChange={setPage} />
            </>
          )}
        </div>
      </Card>
    </>
  );
}

/** Password Reset Management (admins): help users who forgot their password. */
export default function PasswordResetsPage() {
  // ?user=<id> (from User Account Management) opens with that user selected.
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState(() => params.get('user') || null);
  const [resetting, setResetting] = useState(null);
  const [notice, setNotice] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div className={styles.page}>
      <PageHeader
        icon={KeyRound}
        title="Password Reset Management"
        description="Find a user who forgot their password and give them a temporary one. They must choose their own the next time they sign in. Existing passwords can never be viewed."
      />
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}

      <div className={styles.columns}>
        <UserSearch selectedId={selectedId} onSelect={(id) => { setSelectedId(id); setNotice(null); }} />
        {selectedId ? (
          <SelectedUser id={selectedId} reloadKey={reloadKey} onReset={setResetting} />
        ) : (
          <EmptyState icon={Users} compact title="No user selected">Search for a user and choose Select to see their account and reset the password.</EmptyState>
        )}
      </div>

      <ResetHistory reloadKey={reloadKey} />

      <ResetPasswordModal
        user={resetting}
        open={Boolean(resetting)}
        onClose={() => setResetting(null)}
        onDone={(result) => {
          setReloadKey((k) => k + 1);
          setNotice({ type: 'success', text: `${result.user.fullName}'s password was reset and they were signed out everywhere. They must choose a new password at next sign-in.` });
        }}
      />
    </div>
  );
}
