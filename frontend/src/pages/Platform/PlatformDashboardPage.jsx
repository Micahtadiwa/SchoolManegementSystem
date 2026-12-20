import { Link } from 'react-router';
import {
  Activity, Ban, Building2, CalendarDays, CircleCheck, Clock, Coins, FilePlus2, Hourglass, Receipt,
} from 'lucide-react';
import { usePlatformAuth } from '../../context/PlatformAuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { platformService } from '../../services/platformService.js';
import { formatCents, formatDate, formatLongDate, formatNumber, greeting } from '../../utils/format.js';
import { APPROVAL_STATUS, SCHOOL_STATUS } from '../../utils/status.js';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ActivityTimeline from './components/ActivityTimeline.jsx';
import LoadError from './components/LoadError.jsx';
import welcome from '../Dashboard/DashboardPage.module.css';
import styles from './Platform.module.css';

/** Revenue is kept per currency; show the largest and mention the rest. */
function revenueCard(revenue = []) {
  if (!revenue.length) return { value: formatCents(0), note: 'No verified payments yet' };
  const sorted = [...revenue].sort((a, b) => b.amountCents - a.amountCents);
  const [top, ...rest] = sorted;
  return {
    value: formatCents(top.amountCents, top.currency),
    note: rest.length ? `+ ${rest.map((r) => formatCents(r.amountCents, r.currency)).join(', ')}` : 'Verified subscription payments',
  };
}

export default function PlatformDashboardPage() {
  const { admin } = usePlatformAuth();
  const stats = useAsync(() => platformService.stats(), 'stats');
  // Schools (not payments) with a payment waiting: the list total answers it.
  const awaiting = useAsync(() => platformService.schools.list({ payment: 'awaiting_verification', pageSize: 1 }), 'awaiting');
  const recent = useAsync(() => platformService.schools.list({ pageSize: 6 }), 'recent');
  const activity = useAsync(() => platformService.auditLog({ pageSize: 8 }), 'activity');

  const s = stats.data;
  const byStatus = s?.schools.byStatus ?? {};
  const byApproval = s?.schools.byApprovalStatus ?? {};
  const revenue = revenueCard(s?.verifiedRevenue);
  const n = (v) => (v === undefined ? '—' : formatNumber(v));

  return (
    <div className={styles.page}>
      <section className={welcome.welcome}>
        <div className={welcome.welcomeText}>
          <p className={welcome.date}><CalendarDays size={15} aria-hidden="true" /> {formatLongDate()}</p>
          <h1>{greeting()}, {admin.firstName}</h1>
          <p className={welcome.intro}>Here's what's happening across every school on the platform.</p>
        </div>
      </section>

      {stats.error ? (
        <LoadError error={stats.error} onRetry={stats.reload} what="platform statistics" />
      ) : (
        <div className={styles.stats}>
          <DashboardCard icon={Building2} label="Registered schools" loading={stats.loading} value={n(s?.schools.total)}
            note={s && `${formatNumber(s.students)} students · ${formatNumber(s.users)} users`} to="/platform/schools" />
          <DashboardCard icon={CircleCheck} tone="success" label="Active schools" loading={stats.loading}
            value={n(s && (byStatus.active ?? 0))} to="/platform/schools?status=active" />
          <DashboardCard icon={Hourglass} tone="accent" label="Pending approvals" loading={stats.loading}
            value={n(s && (byApproval.pending ?? 0))} note="Registrations waiting for review" to="/platform/registrations" />
          <DashboardCard icon={Ban} tone="neutral" label="Suspended schools" loading={stats.loading}
            value={n(s && (byStatus.suspended ?? 0))} to="/platform/schools?status=suspended" />
          <DashboardCard icon={Receipt} tone="accent" label="Awaiting payment verification" loading={awaiting.loading || stats.loading}
            value={n(awaiting.data?.total)}
            note={s && `${formatNumber(s.paymentsAwaitingVerification)} payment${s.paymentsAwaitingVerification === 1 ? '' : 's'} to check`}
            to="/platform/payments" />
          <DashboardCard icon={Coins} tone="success" label="Subscription revenue" loading={stats.loading}
            value={revenue.value} note={revenue.note} to="/platform/payments?status=verified" />
          <DashboardCard icon={Clock} tone="neutral" label="Expiring in 30 days" loading={stats.loading}
            value={n(s?.subscriptionsExpiringIn30Days)} note="Active subscriptions ending soon" to="/platform/subscriptions" />
        </div>
      )}

      <div className={styles.gridWide}>
        <Card
          title="Recent registrations"
          subtitle="Newest schools on the platform"
          icon={FilePlus2}
          actions={<Link to="/platform/schools" className={styles.muted}>View all</Link>}
        >
          {recent.loading ? (
            <LoadingSpinner label="Loading…" />
          ) : recent.error ? (
            <LoadError error={recent.error} onRetry={recent.reload} what="schools" />
          ) : (
            <DataTable
              caption="Recent registrations"
              empty="No schools have registered yet."
              rows={recent.data.schools}
              columns={[
                {
                  key: 'name', header: 'School', primary: true,
                  render: (r) => (
                    <span className={styles.cellMain}>
                      <Link to={`/platform/schools/${r.id}`}>{r.name}</Link>
                      <span className={styles.cellSub}>{r.code.toUpperCase()}</span>
                    </span>
                  ),
                },
                { key: 'plan', header: 'Plan', render: (r) => r.latestSubscription?.plan?.name ?? '—' },
                {
                  key: 'status', header: 'Status',
                  render: (r) => (
                    <span className={styles.badges}>
                      {r.approvalStatus !== 'approved'
                        ? <StatusBadge map={APPROVAL_STATUS} value={r.approvalStatus} />
                        : <StatusBadge map={SCHOOL_STATUS} value={r.status} />}
                    </span>
                  ),
                },
                { key: 'createdAt', header: 'Registered', align: 'right', render: (r) => formatDate(r.createdAt) },
              ]}
            />
          )}
        </Card>

        <Card title="Recent platform activity" subtitle="Approvals, payments and changes" icon={Activity}>
          {activity.loading ? (
            <LoadingSpinner label="Loading…" />
          ) : activity.error ? (
            <LoadError error={activity.error} onRetry={activity.reload} what="activity" />
          ) : (
            <ActivityTimeline entries={activity.data.entries} />
          )}
        </Card>
      </div>
    </div>
  );
}
