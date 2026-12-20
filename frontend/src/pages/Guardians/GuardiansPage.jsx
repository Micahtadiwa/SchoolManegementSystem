import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Contact, FilterX, GraduationCap, Power, RotateCcw, Search, UserCheck, UserPlus, UserX, Users } from 'lucide-react';
import { GUARDIAN_ACCOUNT_FILTERS, GUARDIAN_ACCOUNT_FILTER_LABELS, GUARDIAN_SORTS, canManageGuardians, guardianFullName } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { guardianService } from '../../services/guardianService.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { formatNumber } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import GuardianTable from './components/GuardianTable.jsx';
import styles from './Guardians.module.css';

const PAGE_SIZE = 20;
const DEFAULTS = { q: '', account: 'all', sort: 'name', page: '1' };
const SORT_LABELS = { name: 'Name (A–Z)', recent: 'Newest first', children: 'Most children' };

/** Search, account filter, sort and page live in the address bar (Back and shared links keep them). */
function useGuardianFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => {
    const f = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, params.get(k) ?? DEFAULTS[k]]));
    if (!GUARDIAN_ACCOUNT_FILTERS.includes(f.account)) f.account = 'all';
    if (!GUARDIAN_SORTS.includes(f.sort)) f.sort = 'name';
    f.page = Math.max(1, Number(f.page) || 1);
    return f;
  }, [params]);
  const setFilters = useCallback(
    (changes) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries({ page: 1, ...changes })) {
            if (v === '' || v == null || String(v) === DEFAULTS[k]) next.delete(k);
            else next.set(k, String(v));
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [filters, setFilters];
}

/** Parents & Guardians: summary cards, search, account filter and the guardians table. */
export default function GuardiansPage() {
  const { user } = useAuth();
  const canManage = canManageGuardians(user.role);
  const location = useLocation();
  const navigate = useNavigate();
  const [filters, setFilters] = useGuardianFilters();
  const [search, setSearch] = useState(filters.q);
  const debounced = useDebouncedValue(search.trim(), 350);
  const [stats, setStats] = useState({ data: null, error: null });
  const [result, setResult] = useState({ data: null, loading: true, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState(location.state?.notice ? { type: 'success', text: location.state.notice } : null);
  const [deactivating, setDeactivating] = useState(null);

  useEffect(() => {
    if (location.state) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (debounced !== filters.q) setFilters({ q: debounced });
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    guardianService.stats().then(
      (data) => !cancelled && setStats({ data, error: null }),
      (error) => !cancelled && setStats({ data: null, error }),
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;
    setResult((r) => ({ ...r, loading: true, error: null }));
    const query = { sort: filters.sort, account: filters.account, page: filters.page, pageSize: PAGE_SIZE, ...(filters.q ? { q: filters.q } : {}) };
    guardianService.list(query).then(
      (data) => !cancelled && setResult({ data, loading: false, error: null }),
      (error) => !cancelled && setResult((r) => ({ ...r, loading: false, error })),
    );
    return () => {
      cancelled = true;
    };
  }, [filters, reloadKey]);

  const s = stats.data;
  const statsLoading = !s && !stats.error;
  const v = (n) => (stats.error ? '—' : formatNumber(n ?? 0));
  const { data, loading, error } = result;
  const total = data?.total ?? 0;
  const filtered = Boolean(filters.q) || filters.account !== 'all';
  const clear = () => {
    setSearch('');
    setFilters({ q: '', account: 'all' });
  };

  return (
    <div className={styles.page}>
      <PageHeader
        icon={Contact}
        title="Parents & Guardians"
        description="Contacts of parents and guardians, the children they're linked to, primary contacts and parent sign-in accounts."
        actions={canManage ? <Button variant="primary" icon={UserPlus} to="/parents/new">Add guardian</Button> : null}
      />

      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}

      <section className={styles.stats} aria-label="Guardian figures">
        <DashboardCard icon={Users} label="Total guardians" value={v(s?.total)} note="Parents and guardians on record" loading={statsLoading} />
        <DashboardCard icon={UserCheck} tone="success" label="With parent accounts" value={v(s?.withAccounts)} note={s ? `${formatNumber(s.activeAccounts)} active` : ' '} to="/parents?account=with" loading={statsLoading} />
        <DashboardCard icon={UserX} tone="neutral" label="Without accounts" value={v(s?.withoutAccounts)} note="Can't sign in yet" to="/parents?account=without" loading={statsLoading} />
        <DashboardCard icon={GraduationCap} tone="accent" label="Linked students" value={v(s?.linkedStudents)} note="Current students with a guardian" to="/students" loading={statsLoading} />
      </section>

      {s?.studentsWithoutGuardian > 0 && (
        <Notification type="warning" title="Students without a guardian">
          {formatNumber(s.studentsWithoutGuardian)} current student{s.studentsWithoutGuardian === 1 ? ' has' : 's have'} no parent or guardian on record. Link a guardian from their profile or from a guardian's page. <Link to="/students">Open Students</Link>
        </Notification>
      )}

      <Card padded={false} className={styles.tableCard}>
        <div className={styles.toolbar}>
          <Input
            className={styles.search}
            icon={Search}
            type="search"
            aria-label="Search guardians"
            placeholder="Search by name, phone, email or national ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <SegmentedControl
            label="Parent accounts"
            hideLabel
            options={GUARDIAN_ACCOUNT_FILTERS.map((k) => ({ value: k, label: GUARDIAN_ACCOUNT_FILTER_LABELS[k] }))}
            value={filters.account}
            onChange={(account) => setFilters({ account })}
          />
          <Select aria-label="Sort by" options={GUARDIAN_SORTS.map((k) => ({ value: k, label: SORT_LABELS[k] }))} value={filters.sort} onChange={(e) => setFilters({ sort: e.target.value })} />
          {filtered && <Button variant="ghost" icon={FilterX} onClick={clear}>Clear</Button>}
        </div>
        <div className={styles.results} aria-busy={loading}>
          {error ? (
            <div className={styles.state}>
              <Notification type="error" title="Could not load guardians">{error.message}</Notification>
              <Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
            </div>
          ) : !data ? (
            <LoadingSpinner block label="Loading guardians…" />
          ) : total === 0 && !filtered ? (
            <EmptyState icon={Contact} title="No guardians yet" actions={canManage ? <Button variant="primary" icon={UserPlus} to="/parents/new">Add the first guardian</Button> : null}>
              Guardians added here, or when students are registered, appear with their contacts and children.
            </EmptyState>
          ) : (
            <>
              <p className={styles.count} aria-live="polite">{loading ? 'Updating…' : `${formatNumber(total)} guardian${total === 1 ? '' : 's'}`}</p>
              <div className={loading ? styles.dim : undefined}>
                <GuardianTable rows={data.guardians} canManage={canManage} onDeactivate={setDeactivating} />
              </div>
              <div className={styles.pager}>
                <Pagination page={data.page} pageSize={data.pageSize} total={total} onChange={(page) => setFilters({ page })} />
              </div>
            </>
          )}
        </div>
      </Card>

      <ConfirmationModal
        open={Boolean(deactivating)}
        onClose={() => setDeactivating(null)}
        title="Deactivate parent account?"
        icon={Power}
        confirmLabel="Deactivate"
        busyLabel="Deactivating…"
        onConfirm={async () => {
          await guardianService.updateAccount(deactivating.id, { isActive: false });
          setNotice({ type: 'success', text: `${guardianFullName(deactivating)}'s parent account has been deactivated and signed out everywhere.` });
          setDeactivating(null);
          setReloadKey((k) => k + 1);
        }}
      >
        {deactivating && <p>{guardianFullName(deactivating)} won't be able to sign in until the account is activated again from their profile. The guardian record and links to children are kept.</p>}
      </ConfirmationModal>
    </div>
  );
}
