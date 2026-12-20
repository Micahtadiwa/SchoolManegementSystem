import { useParams } from 'react-router';
import {
  Activity, ArrowLeft, Building2, CalendarDays, CreditCard, Hash, Mail, MapPin, Phone, Quote, ShieldCheck, UserRound, Users,
} from 'lucide-react';
import { SCHOOL_TYPE_LABELS } from '@smc/shared';
import { useAsync } from '../../hooks/useAsync.js';
import { platformService } from '../../services/platformService.js';
import { invoiceSummary } from '../../utils/billing.js';
import { formatCents, formatDate, formatDateTime, formatNumber, fullName, timeAgo } from '../../utils/format.js';
import {
  APPROVAL_STATUS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS, SCHOOL_STATUS, SUBSCRIPTION_STATUS, daysLeft,
  effectiveSubscriptionStatus,
} from '../../utils/status.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import SchoolLogo from '../../components/common/SchoolLogo.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ActivityTimeline from './components/ActivityTimeline.jsx';
import LoadError from './components/LoadError.jsx';
import PaymentActions from './components/PaymentActions.jsx';
import SchoolActions from './components/SchoolActions.jsx';
import styles from './Platform.module.css';
import own from './SchoolDetailPage.module.css';

const sumCents = (payments, status) => payments.filter((p) => p.status === status).reduce((n, p) => n + p.amountCents, 0);

/** One school's profile for the platform: registration, subscription history, payments, admins and activity. */
export default function SchoolDetailPage() {
  const { id } = useParams();
  const detail = useAsync(() => platformService.schools.get(id), id);

  if (detail.loading && !detail.data) return <LoadingSpinner block label="Loading school…" />;
  if (detail.error) {
    return (
      <div className={styles.page}>
        <Button to="/platform/schools" variant="ghost" icon={ArrowLeft}>All schools</Button>
        <LoadError error={detail.error} onRetry={detail.error.status === 404 ? null : detail.reload} what="this school" />
      </div>
    );
  }

  const school = detail.data;
  const subs = school.subscriptions ?? [];
  const current = subs.find((s) => s.status === 'active') ?? null;
  const awaiting = subs.find((s) => s.status === 'pending_payment') ?? null;
  const currency = awaiting?.currency ?? current?.currency ?? school.settings?.currency ?? 'USD';
  const counts = school._count ?? {};
  const left = daysLeft(current);

  return (
    <div className={styles.page}>
      <div>
        <Button to="/platform/schools" variant="ghost" size="sm" icon={ArrowLeft}>All schools</Button>
      </div>

      <PageHeader
        icon={Building2}
        eyebrow={`${school.code.toUpperCase()} · ${SCHOOL_TYPE_LABELS[school.type] ?? school.type}`}
        title={school.name}
        description={
          <span className={styles.badges}>
            <StatusBadge map={SCHOOL_STATUS} value={school.status} />
            <StatusBadge map={APPROVAL_STATUS} value={school.approvalStatus} />
          </span>
        }
        actions={<SchoolActions school={school} currency={currency} onDone={detail.reload} />}
      />

      {school.approvalStatus === 'rejected' && (
        <Notification type="error" title={`Registration rejected ${formatDate(school.rejectedAt)}`}>{school.rejectionReason}</Notification>
      )}
      {school.status === 'suspended' && (
        <Notification type="warning" title={`Suspended ${formatDate(school.suspendedAt)}`}>{school.suspensionReason}</Notification>
      )}
      {awaiting?.isTrial && school.approvalStatus === 'pending' && (
        <Notification type="info" title="Registration awaiting review: free trial">
          The school chose the free trial, so no payment is needed. Approving it starts a{' '}
          {awaiting.plan?.trialMonths || 1}-month trial; after that it pays per user each month.
        </Notification>
      )}
      {awaiting && !awaiting.isTrial && school.approvalStatus === 'pending' && (
        <Notification type="info" title="Registration awaiting review: first month paid up front">
          {formatCents(awaiting.amountCents, awaiting.currency)} due ({invoiceSummary(awaiting)}) ·{' '}
          {formatCents(sumCents(awaiting.payments, 'verified'), awaiting.currency)} verified ·{' '}
          {formatCents(sumCents(awaiting.payments, 'pending'), awaiting.currency)} awaiting verification.
          Verify the payment below, then approve the school.
        </Notification>
      )}

      <div className={styles.stats}>
        <DashboardCard icon={Users} label="Students" value={formatNumber(counts.students ?? 0)} />
        <DashboardCard icon={UserRound} tone="neutral" label="Staff" value={formatNumber(counts.staff ?? 0)} />
        <DashboardCard icon={Building2} tone="success" label="Classes" value={formatNumber(counts.classes ?? 0)} />
        <DashboardCard icon={ShieldCheck} tone="neutral" label="User accounts" value={formatNumber(counts.users ?? 0)}
          note={`${formatNumber(school.totals?.billableUsers ?? 0)} billable (parents are free)`} />
        <DashboardCard icon={CreditCard} tone="accent" label="Total paid (verified)" value={formatCents(school.totals?.verifiedCents ?? 0, currency)} />
      </div>

      <div className={styles.grid}>
        <Card title="School profile" icon={Building2}>
          <div className={own.identity}>
            <SchoolLogo url={school.logoUrl} size={48} />
            <div>
              <strong>{school.name}</strong>
              {school.settings?.motto && <p className={styles.muted}>“{school.settings.motto}”</p>}
            </div>
          </div>
          <DetailList
            items={[
              { label: 'Address', value: school.address, icon: MapPin },
              { label: 'Phone', value: school.phone, icon: Phone },
              { label: 'Email', value: school.email, icon: Mail },
              { label: 'Head', value: school.settings?.headName, icon: UserRound },
              { label: 'Currency', value: school.settings?.currency, icon: Quote },
            ]}
          />
        </Card>

        <Card title="Registration" icon={Hash}>
          <DetailList
            items={[
              { label: 'School code', value: <code>{school.code.toUpperCase()}</code> },
              { label: 'Registered', value: formatDateTime(school.createdAt), icon: CalendarDays },
              { label: 'Approved', value: school.approvedAt && formatDateTime(school.approvedAt) },
              { label: 'Rejected', value: school.rejectedAt && formatDateTime(school.rejectedAt) },
              { label: 'Reviewed by', value: school.reviewedBy && fullName(school.reviewedBy) },
            ]}
          />
        </Card>
      </div>

      <Card title="Current subscription" icon={CreditCard}>
        {current ? (
          <DetailList
            columns={2}
            items={[
              { label: 'Plan', value: current.plan?.name },
              { label: 'Status', value: <StatusBadge map={SUBSCRIPTION_STATUS} value={effectiveSubscriptionStatus(current)} /> },
              { label: 'Period', value: `${formatDate(current.startDate)} – ${formatDate(current.endDate)}` },
              { label: 'Days left', value: left === null ? null : left < 0 ? `Ended ${-left} days ago` : String(left) },
              { label: 'Amount', value: current.isTrial ? 'Free trial' : `${formatCents(current.amountCents, current.currency)} (${invoiceSummary(current)})` },
              { label: 'Activated by', value: current.activatedBy && `${fullName(current.activatedBy)} · ${formatDate(current.activatedAt)}` },
            ]}
          />
        ) : (
          <p className={styles.muted}>No active subscription.</p>
        )}
      </Card>

      <Card title="Subscription & renewal history" subtitle="Newest first, with every payment submitted for each period">
        {subs.length === 0 ? (
          <p className={styles.muted}>No subscriptions.</p>
        ) : (
          <div className={own.history}>
            {subs.map((s) => (
              <section key={s.id} className={own.historyItem}>
                <header className={own.historyHead}>
                  <span className={styles.cellMain}>
                    <span className={styles.cellTitle}>
                      {s.isTrial ? `${s.plan?.name} · Free trial` : `${s.plan?.name} · ${formatCents(s.amountCents, s.currency)} · ${invoiceSummary(s)}`}
                      {s.previousSubscriptionId && <> <Badge>Renewal</Badge></>}
                    </span>
                    <span className={styles.cellSub}>
                      {s.startDate ? `${formatDate(s.startDate)} – ${formatDate(s.endDate)}` : `Requested ${formatDate(s.createdAt)}`}
                    </span>
                  </span>
                  <StatusBadge map={SUBSCRIPTION_STATUS} value={effectiveSubscriptionStatus(s)} />
                </header>
                <DataTable
                  caption={`Payments for ${s.plan?.name}`}
                  empty="No payments submitted."
                  rows={s.payments ?? []}
                  columns={[
                    {
                      key: 'reference', header: 'Reference', primary: true,
                      render: (p) => (
                        <span className={styles.cellMain}>
                          <span>{p.reference}</span>
                          <span className={styles.cellSub}>
                            {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                            {p.proofUrl && <> · <a href={p.proofUrl} target="_blank" rel="noreferrer noopener">Proof</a></>}
                          </span>
                        </span>
                      ),
                    },
                    { key: 'paidAt', header: 'Paid on', render: (p) => formatDate(p.paidAt) },
                    { key: 'amount', header: 'Amount', align: 'right', render: (p) => formatCents(p.amountCents, p.currency) },
                    {
                      key: 'status', header: 'Status',
                      render: (p) => (
                        <span className={styles.cellMain}>
                          <StatusBadge map={PAYMENT_STATUS} value={p.status} />
                          {p.reviewedBy && <span className={styles.cellSub}>{fullName(p.reviewedBy)} · {formatDate(p.reviewedAt)}</span>}
                          {p.rejectionReason && <span className={styles.reason}>{p.rejectionReason}</span>}
                        </span>
                      ),
                    },
                    {
                      key: 'actions', header: '', align: 'right',
                      render: (p) => <PaymentActions payment={p} schoolName={school.name} onDone={detail.reload} />,
                    },
                  ]}
                />
              </section>
            ))}
          </div>
        )}
      </Card>

      <div className={styles.grid}>
        <Card title="School administrators" subtitle="Admin accounts of this school" icon={ShieldCheck}>
          {school.admins ? (
            <DataTable
              caption="School administrators"
              empty="This school has no administrator accounts."
              rows={school.admins}
              columns={[
                {
                  key: 'name', header: 'Name', primary: true,
                  render: (a) => (
                    <span className={styles.cellMain}>
                      <span>{fullName(a)}</span>
                      <span className={styles.cellSub}>{a.email}{a.username ? ` · ${a.username}` : ''}</span>
                    </span>
                  ),
                },
                { key: 'active', header: 'Account', render: (a) => (a.isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>) },
                { key: 'lastLoginAt', header: 'Last sign-in', render: (a) => (a.lastLoginAt ? timeAgo(a.lastLoginAt) : 'Never') },
              ]}
            />
          ) : (
            <p className={styles.muted}>Not available from the API.</p>
          )}
        </Card>

        <Card title="Activity" subtitle="Platform events for this school" icon={Activity}>
          <ActivityTimeline entries={school.platformAuditLogs} showSchool={false} />
        </Card>
      </div>
    </div>
  );
}
