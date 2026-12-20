import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Clock, Eye, KeyRound, MoreHorizontal, Power, PowerOff, Search, UserCheck, UserCog, UserX, Users } from 'lucide-react';
import {
  ROLES,
  ROLE_LABELS,
  USER_ACCOUNT_SORTS,
  USER_ACCOUNT_SORT_LABELS,
  USER_ACCOUNT_TABS,
  USER_ACCOUNT_TAB_LABELS,
} from '@smc/shared';
import { userAccountService } from '../../services/userAccountService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useDebounced } from '../Fees/useFees.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Dropdown, { DropdownItem } from '../../components/common/Dropdown.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import { AccountStatusBadge, AccountStatusModal, LoginNote } from './components/AccountBits.jsx';
import styles from './UserAccounts.module.css';

const ROLE_OPTIONS = Object.values(ROLES).map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const SORT_OPTIONS = USER_ACCOUNT_SORTS.map((s) => ({ value: s, label: USER_ACCOUNT_SORT_LABELS[s] }));
const TAB_ICONS = { all: Users, active: UserCheck, inactive: UserX, never: Clock };
const FILTER_KEYS = ['tab', 'q', 'role', 'registeredFrom', 'registeredTo', 'sort', 'page'];

/** Actions menu for one account row. */
function RowActions({ account, onView, onStatus, onReset }) {
  return (
    <Dropdown
      label={`Actions for ${account.fullName}`}
      trigger={({ open, ...props }) => (
        <Button size="sm" variant="ghost" icon={MoreHorizontal} aria-label={`Actions for ${account.fullName}`} aria-expanded={open} {...props} />
      )}
    >
      {({ close }) => (
        <>
          <DropdownItem icon={Eye} onClick={() => { close(); onView(account); }}>View account</DropdownItem>
          {account.isActive ? (
            <DropdownItem
              icon={PowerOff}
              tone="danger"
              disabled={account.isSelf}
              title={account.isSelf ? "You can't deactivate your own account" : undefined}
              onClick={() => { close(); onStatus(account); }}
            >
              Deactivate account
            </DropdownItem>
          ) : (
            <DropdownItem icon={Power} onClick={() => { close(); onStatus(account); }}>Activate account</DropdownItem>
          )}
          <DropdownItem icon={KeyRound} disabled={account.isSelf} onClick={() => { close(); onReset(account); }}>Reset password</DropdownItem>
        </>
      )}
    </Dropdown>
  );
}

/** User Account Management (admins): every sign-in account, its status and sign-in activity. */
export default function UserAccountsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? '']));
  const tab = USER_ACCOUNT_TABS.includes(filters.tab) ? filters.tab : 'all';
  const [q, setQ] = useState(filters.q);
  const query = useDebounced(q.trim(), 300);
  const page = Number(filters.page) || 1;

  const [changing, setChanging] = useState(null);
  const [notice, setNotice] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const request = { tab, q: query, role: filters.role, registeredFrom: filters.registeredFrom, registeredTo: filters.registeredTo, sort: filters.sort || 'name', page };
  const list = useAsync(() => userAccountService.list(request), `${JSON.stringify(request)}|${reloadKey}`);

  /** Changes filters in the URL; any change but paging goes back to page 1. */
  function setFilter(changes) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v == null || (k === 'tab' && v === 'all') || (k === 'page' && Number(v) <= 1)) next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  }

  // Keep the URL in step with the (debounced) search box.
  useEffect(() => {
    if (query !== (params.get('q') ?? '')) setFilter({ q: query });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const stats = list.data?.stats;
  const filtered = Boolean(query || filters.role || filters.registeredFrom || filters.registeredTo);
  const clearFilters = () => {
    setQ('');
    setParams(tab === 'all' ? {} : { tab }, { replace: true });
  };

  return (
    <div className={styles.page}>
      <PageHeader
        icon={UserCog}
        title="User Account Management"
        description="Every sign-in account in your school. Account status is set by an administrator; sign-in activity is shown separately, so not signing in for a while never makes an account inactive."
      />
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}

      <div className={styles.stats}>
        <DashboardCard icon={Users} label="Total registered users" value={stats?.total ?? '—'} loading={!stats && list.loading} />
        <DashboardCard icon={UserCheck} tone="success" label="Active users" value={stats?.active ?? '—'} note="Allowed to sign in" loading={!stats && list.loading} />
        <DashboardCard icon={UserX} tone="error" label="Inactive users" value={stats?.inactive ?? '—'} note="Deactivated by an administrator" loading={!stats && list.loading} />
        <DashboardCard icon={Clock} tone="accent" label="Never logged in" value={stats?.neverLoggedIn ?? '—'} note="No successful sign-in recorded" loading={!stats && list.loading} />
      </div>

      <Card>
        <div className={styles.stack}>
          <Tabs
            label="Account status"
            idPrefix="accounts-tab"
            value={tab}
            onChange={(key) => setFilter({ tab: key })}
            tabs={USER_ACCOUNT_TABS.map((key) => ({
              key,
              label: USER_ACCOUNT_TAB_LABELS[key],
              icon: TAB_ICONS[key],
              badge: stats ? String({ all: stats.total, active: stats.active, inactive: stats.inactive, never: stats.neverLoggedIn }[key]) : null,
            }))}
          />
          <div role="tabpanel" id={`accounts-tab-${tab}-panel`} aria-labelledby={`accounts-tab-${tab}`} className={styles.stack}>
            <div className={styles.filters}>
              <Input label="Search" icon={Search} type="search" placeholder="Name, username, email, admission or staff number" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
              <Select label="User type" placeholder="All user types" options={ROLE_OPTIONS} value={filters.role} onChange={(e) => setFilter({ role: e.target.value })} />
              <Input label="Registered from" type="date" value={filters.registeredFrom} max={filters.registeredTo || undefined} onChange={(e) => setFilter({ registeredFrom: e.target.value })} />
              <Input label="Registered to" type="date" value={filters.registeredTo} min={filters.registeredFrom || undefined} onChange={(e) => setFilter({ registeredTo: e.target.value })} />
              <Select label="Sort by" options={SORT_OPTIONS} value={filters.sort || 'name'} onChange={(e) => setFilter({ sort: e.target.value === 'name' ? '' : e.target.value })} />
            </div>
            {filtered && (
              <div className={styles.filterBar}>
                <span className={styles.muted}>{list.data ? `${list.data.total} matching account${list.data.total === 1 ? '' : 's'}` : 'Filtering…'}</span>
                <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>
              </div>
            )}

            {list.error ? (
              <Notification type="error" title="Couldn't load accounts">
                {list.error.message} <Button size="sm" variant="ghost" onClick={list.reload}>Try again</Button>
              </Notification>
            ) : !list.data ? (
              <LoadingSpinner block label="Loading accounts…" />
            ) : list.data.total === 0 ? (
              <EmptyState icon={Users} compact title={filtered ? 'No accounts match these filters' : `No ${USER_ACCOUNT_TAB_LABELS[tab].toLowerCase()} accounts`}>
                {filtered ? <Button size="sm" onClick={clearFilters}>Clear filters</Button> : 'Accounts are created from staff, parent and student profiles.'}
              </EmptyState>
            ) : (
              <div className={list.loading ? styles.refreshing : undefined} aria-busy={list.loading}>
                <DataTable
                  caption="User accounts"
                  rows={list.data.accounts}
                  columns={[
                    {
                      key: 'name', header: 'Full name', primary: true,
                      render: (a) => (
                        <button type="button" className={styles.nameLink} onClick={() => navigate(`/user-accounts/${a.id}`)}>
                          <strong>{a.fullName}{a.isSelf ? ' (you)' : ''}</strong>
                          {a.reference && <span className={styles.muted}>{a.reference}</span>}
                        </button>
                      ),
                    },
                    { key: 'username', header: 'Username', render: (a) => a.username ?? '—' },
                    { key: 'contact', header: 'Email or phone', render: (a) => <span className={styles.cellStack}><span>{a.email}</span>{a.phone && <span className={styles.muted}>{a.phone}</span>}</span> },
                    { key: 'role', header: 'User type', render: (a) => a.roleLabel },
                    { key: 'placement', header: 'Class or department', render: (a) => a.placement ?? '—' },
                    { key: 'status', header: 'Account status', render: (a) => <span className={styles.badges}><AccountStatusBadge account={a} /><LoginNote account={a} /></span> },
                    { key: 'login', header: 'Last login', render: (a) => (a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Never') },
                    { key: 'registered', header: 'Registered', render: (a) => formatDate(a.createdAt) },
                    {
                      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
                      render: (a) => (
                        <RowActions
                          account={a}
                          onView={(acc) => navigate(`/user-accounts/${acc.id}`)}
                          onStatus={setChanging}
                          onReset={(acc) => navigate(`/password-resets?user=${encodeURIComponent(acc.id)}`)}
                        />
                      ),
                    },
                  ]}
                />
                <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={(p) => setFilter({ page: p })} />
              </div>
            )}
          </div>
        </div>
      </Card>

      <AccountStatusModal
        account={changing}
        open={Boolean(changing)}
        onClose={() => setChanging(null)}
        onDone={({ account }) => {
          setChanging(null);
          setReloadKey((k) => k + 1);
          setNotice({
            type: 'success',
            text: account.isActive
              ? `${account.fullName}'s account is active again. They can sign in with their existing password.`
              : `${account.fullName}'s account was deactivated and signed out everywhere.`,
          });
        }}
      />
    </div>
  );
}
