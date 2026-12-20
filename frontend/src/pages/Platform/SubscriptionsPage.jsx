import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Layers, Pencil, Plus, School } from 'lucide-react';
import { PLATFORM_ROLES, formatMonths, getPlatformModule } from '@smc/shared';
import { usePlatformAuth } from '../../context/PlatformAuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { platformService } from '../../services/platformService.js';
import { formatCents, formatDate, formatNumber } from '../../utils/format.js';
import { SUBSCRIPTION_STATUS, daysLeft, effectiveSubscriptionStatus, isRunning } from '../../utils/status.js';
import { invoiceSummary } from '../../utils/billing.js';
import { getIcon } from '../../utils/icons.js';
import { cx } from '../../utils/cx.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import LoadError from './components/LoadError.jsx';
import PlanModal from './PlanModal.jsx';
import styles from './Platform.module.css';

const MODULE = getPlatformModule('platform-subscriptions');
const SCHOOLS_PAGE_SIZE = 100; // the API's maximum
const SUB_FILTERS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'trial', label: 'Free trial' },
  { value: 'expiring', label: 'Ending in 30 days' },
  { value: 'expired', label: 'Expired' },
  { value: 'pending_payment', label: 'Awaiting payment' },
  { value: 'cancelled', label: 'Cancelled' },
];

function matches(filter, sub) {
  if (!filter) return true;
  const status = effectiveSubscriptionStatus(sub);
  if (filter === 'expiring') {
    const d = daysLeft(sub);
    return isRunning(status) && d !== null && d <= 30;
  }
  return status === filter;
}

/**
 * Subscription plans (prices and durations) and every school's current
 * subscription. Per-school renewal history is on each school's profile.
 */
export default function SubscriptionsPage() {
  const { admin } = usePlatformAuth();
  const isSuper = admin.role === PLATFORM_ROLES.SUPER_ADMIN;
  const plans = useAsync(() => platformService.plans.list(), 'plans');
  const [editing, setEditing] = useState(null); // null | 'new' | plan
  const [saved, setSaved] = useState(null);

  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const schools = useAsync(() => platformService.schools.list({ page, pageSize: SCHOOLS_PAGE_SIZE }), `schools:${page}`);

  const rows = useMemo(
    () => (schools.data?.schools ?? []).filter((s) => s.latestSubscription && matches(filter, s.latestSubscription)),
    [schools.data, filter],
  );
  const countFor = (f) => (schools.data?.schools ?? []).filter((s) => s.latestSubscription && matches(f, s.latestSubscription)).length;

  return (
    <div className={styles.page}>
      <PageHeader icon={getIcon(MODULE.icon)} title={MODULE.title} description={MODULE.description} />

      {saved && <Notification type="success" onClose={() => setSaved(null)}>Plan “{saved.name}” saved.</Notification>}

      <Card
        title="Subscription plans"
        subtitle={isSuper ? 'Per-user monthly prices and the free trial. Parents are never billed.' : 'Only super administrators can change plans'}
        icon={Layers}
        actions={isSuper && <Button size="sm" variant="primary" icon={Plus} onClick={() => setEditing('new')}>New plan</Button>}
      >
        {plans.loading && !plans.data ? (
          <LoadingSpinner label="Loading plans…" />
        ) : plans.error ? (
          <LoadError error={plans.error} onRetry={plans.reload} what="plans" />
        ) : (
          <DataTable
            caption="Subscription plans"
            empty="No plans yet. Create one so schools can register."
            rows={plans.data}
            columns={[
              {
                key: 'name', header: 'Plan', primary: true,
                render: (p) => (
                  <span className={styles.cellMain}>
                    <span className={styles.cellTitle}>{p.name}</span>
                    <span className={styles.cellSub}>{p.code}{p.description ? ` · ${p.description}` : ''}</span>
                  </span>
                ),
              },
              { key: 'first', header: 'First month / user', align: 'right', render: (p) => formatCents(p.newUserPriceCents, p.currency) },
              { key: 'monthly', header: 'Monthly / user', align: 'right', render: (p) => formatCents(p.monthlyUserPriceCents, p.currency) },
              { key: 'trial', header: 'Free trial', render: (p) => (p.trialMonths > 0 ? formatMonths(p.trialMonths) : 'None') },
              { key: 'subs', header: 'Subscriptions', align: 'right', render: (p) => formatNumber(p._count?.subscriptions ?? 0) },
              { key: 'active', header: 'Status', render: (p) => (p.isActive ? <Badge tone="success" dot>Available</Badge> : <Badge>Retired</Badge>) },
              ...(isSuper
                ? [{
                    key: 'edit', header: '', align: 'right',
                    render: (p) => <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(p)}>Edit</Button>,
                  }]
                : []),
            ]}
          />
        )}
      </Card>

      <Card title="School subscriptions" subtitle="Each school's latest subscription. Open a school for its full renewal history." icon={School}>
        {schools.loading && !schools.data ? (
          <LoadingSpinner label="Loading subscriptions…" />
        ) : schools.error ? (
          <LoadError error={schools.error} onRetry={schools.reload} what="subscriptions" />
        ) : (
          <>
            <div className={styles.chips} role="tablist" aria-label="Subscription status">
              {SUB_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.value}
                  className={cx(styles.chip, filter === f.value && styles.chipActive)}
                  onClick={() => setFilter(f.value)}
                >
                  {f.label} <span className={styles.chipCount}>{countFor(f.value)}</span>
                </button>
              ))}
            </div>
            <DataTable
              caption="School subscriptions"
              empty="No subscriptions match."
              rows={rows}
              columns={[
                {
                  key: 'school', header: 'School', primary: true,
                  render: (s) => (
                    <span className={styles.cellMain}>
                      <Link to={`/platform/schools/${s.id}`}>{s.name}</Link>
                      <span className={styles.cellSub}>{s.code}</span>
                    </span>
                  ),
                },
                { key: 'plan', header: 'Plan', render: (s) => s.latestSubscription.plan?.name },
                {
                  key: 'amount', header: 'Amount', align: 'right',
                  render: (s) => (s.latestSubscription.isTrial ? 'Free' : (
                    <span className={styles.cellMain}>
                      <span>{formatCents(s.latestSubscription.amountCents, s.latestSubscription.currency)}</span>
                      <span className={styles.cellSub}>{invoiceSummary(s.latestSubscription)}</span>
                    </span>
                  )),
                },
                {
                  key: 'period', header: 'Period',
                  render: (s) => {
                    const sub = s.latestSubscription;
                    if (!sub.startDate) return <span className={styles.muted}>Not started</span>;
                    const d = daysLeft(sub);
                    return (
                      <span className={styles.cellMain}>
                        <span>{formatDate(sub.startDate)} – {formatDate(sub.endDate)}</span>
                        {d !== null && d >= 0 && <span className={styles.cellSub}>{d} day{d === 1 ? '' : 's'} left</span>}
                      </span>
                    );
                  },
                },
                { key: 'status', header: 'Status', render: (s) => <StatusBadge map={SUBSCRIPTION_STATUS} value={effectiveSubscriptionStatus(s.latestSubscription)} /> },
              ]}
            />
            <Pagination page={schools.data.page} pageSize={schools.data.pageSize} total={schools.data.total} onChange={setPage} />
          </>
        )}
      </Card>

      {editing && (
        <PlanModal
          open
          plan={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(p) => {
            setEditing(null);
            setSaved(p);
            plans.reload();
          }}
        />
      )}
    </div>
  );
}
