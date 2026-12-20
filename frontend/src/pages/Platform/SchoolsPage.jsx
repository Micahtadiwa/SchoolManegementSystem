import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, Search } from 'lucide-react';
import { APPROVAL_STATUSES, SCHOOL_STATUSES, SCHOOL_TYPE_LABELS, getPlatformModule } from '@smc/shared';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { platformService } from '../../services/platformService.js';
import { formatCents, formatDate, formatNumber } from '../../utils/format.js';
import {
  APPROVAL_STATUS, PLATFORM_PAYMENT_FILTERS, SCHOOL_STATUS, SUBSCRIPTION_STATUS, effectiveSubscriptionStatus,
} from '../../utils/status.js';
import { getIcon } from '../../utils/icons.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import LoadError from './components/LoadError.jsx';
import styles from './Platform.module.css';

const MODULE = getPlatformModule('platform-schools');
const PAGE_SIZE = 25;
const FILTER_KEYS = ['status', 'approvalStatus', 'payment'];

const toOptions = (values, map) => values.map((v) => ({ value: v, label: map[v]?.label ?? map[v] ?? v }));

/** All registered schools: search, filter by status / approval / payment, and open a school's profile. */
export default function SchoolsPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const debouncedQ = useDebouncedValue(q.trim());
  const page = Math.max(1, Number(params.get('page')) || 1);

  const setParam = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== 'page') next.delete('page');
        return next;
      },
      { replace: true },
    );

  // Keep the search text in the URL once the user stops typing.
  useEffect(() => {
    if ((params.get('q') ?? '') !== debouncedQ) setParam('q', debouncedQ);
  }, [debouncedQ]);

  const query = {
    q: params.get('q') || undefined,
    ...Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || undefined])),
    page,
    pageSize: PAGE_SIZE,
  };
  const list = useAsync(() => platformService.schools.list(query), JSON.stringify(query));
  const filtered = Boolean(query.q || FILTER_KEYS.some((k) => query[k]));

  return (
    <div className={styles.page}>
      <PageHeader icon={getIcon(MODULE.icon)} title={MODULE.title} description={MODULE.description} />

      <Card padded>
        <div className={styles.filters}>
          <Input
            label="Search"
            icon={Search}
            type="search"
            placeholder="Name, code or email"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select label="School status" placeholder="Any status" value={params.get('status') ?? ''}
            onChange={(e) => setParam('status', e.target.value)} options={toOptions(SCHOOL_STATUSES, SCHOOL_STATUS)} />
          <Select label="Approval" placeholder="Any approval" value={params.get('approvalStatus') ?? ''}
            onChange={(e) => setParam('approvalStatus', e.target.value)} options={toOptions(APPROVAL_STATUSES, APPROVAL_STATUS)} />
          <Select label="Payment" placeholder="Any payment" value={params.get('payment') ?? ''}
            onChange={(e) => setParam('payment', e.target.value)}
            options={Object.entries(PLATFORM_PAYMENT_FILTERS).map(([value, label]) => ({ value, label }))} />
        </div>

        {list.loading && !list.data ? (
          <LoadingSpinner label="Loading schools…" />
        ) : list.error ? (
          <LoadError error={list.error} onRetry={list.reload} what="schools" />
        ) : (
          <>
            <p className={styles.muted} aria-live="polite">
              {formatNumber(list.data.total)} school{list.data.total === 1 ? '' : 's'}
              {filtered && (
                <> · <button type="button" className={styles.chip} onClick={() => { setQ(''); setParams({}, { replace: true }); }}>Clear filters</button></>
              )}
            </p>
            <DataTable
              caption="Schools"
              empty={filtered ? 'No schools match these filters.' : 'No schools have registered yet.'}
              rows={list.data.schools}
              columns={[
                {
                  key: 'name', header: 'School', primary: true,
                  render: (r) => (
                    <span className={styles.cellMain}>
                      <Link to={`/platform/schools/${r.id}`}>{r.name}</Link>
                      <span className={styles.cellSub}>{r.code.toUpperCase()} · {SCHOOL_TYPE_LABELS[r.type] ?? r.type}</span>
                    </span>
                  ),
                },
                {
                  key: 'status', header: 'Status',
                  render: (r) => (
                    <span className={styles.badges}>
                      <StatusBadge map={SCHOOL_STATUS} value={r.status} />
                      {r.approvalStatus !== 'approved' && <StatusBadge map={APPROVAL_STATUS} value={r.approvalStatus} />}
                    </span>
                  ),
                },
                {
                  key: 'subscription', header: 'Subscription',
                  render: (r) => {
                    const sub = r.latestSubscription;
                    if (!sub) return <span className={styles.muted}>None</span>;
                    return (
                      <span className={styles.cellMain}>
                        <span>{sub.plan?.name} · {sub.isTrial ? 'Free trial' : formatCents(sub.amountCents, sub.currency)}</span>
                        <span className={styles.cellSub}>
                          {SUBSCRIPTION_STATUS[effectiveSubscriptionStatus(sub)]?.label}
                          {sub.endDate && ` · ends ${formatDate(sub.endDate)}`}
                        </span>
                      </span>
                    );
                  },
                },
                {
                  key: 'payments', header: 'Payments',
                  render: (r) => r.paymentsAwaitingVerification > 0
                    ? <Badge tone="accent" dot>{r.paymentsAwaitingVerification} to verify</Badge>
                    : <span className={styles.muted}>—</span>,
                },
                { key: 'students', header: 'Students', align: 'right', render: (r) => formatNumber(r.studentCount) },
                { key: 'createdAt', header: 'Registered', render: (r) => formatDate(r.createdAt) },
                {
                  key: 'open', header: '', align: 'right',
                  render: (r) => <Button size="sm" variant="ghost" to={`/platform/schools/${r.id}`} iconRight={ArrowUpRight}>View</Button>,
                },
              ]}
            />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={(p) => setParam('page', String(p))} />
          </>
        )}
      </Card>
    </div>
  );
}
