import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { SCHOOL_TYPE_LABELS, getPlatformModule } from '@smc/shared';
import { useAsync } from '../../hooks/useAsync.js';
import { platformService } from '../../services/platformService.js';
import { formatCents, formatDate, formatNumber } from '../../utils/format.js';
import { APPROVAL_STATUS, PLATFORM_PAYMENT_FILTERS } from '../../utils/status.js';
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
import Select from '../../components/common/Select.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import LoadError from './components/LoadError.jsx';
import SchoolActions from './components/SchoolActions.jsx';
import styles from './Platform.module.css';

const MODULE = getPlatformModule('platform-registrations');
const PAGE_SIZE = 25;
const TABS = [
  { value: 'pending', label: 'Waiting for review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

/** Payment state of a registration, from what the schools list returns. */
function PaymentState({ school }) {
  if (school.paymentsAwaitingVerification > 0) {
    return <Badge tone="accent" dot>{school.paymentsAwaitingVerification} awaiting verification</Badge>;
  }
  return <span className={styles.muted}>No payment waiting</span>;
}

/**
 * Newly registered schools and their review. The table shows what the school
 * submitted, its chosen plan, registration date and payment state; "Review"
 * opens the full profile with the payments to verify.
 */
export default function RegistrationsPage() {
  const [approvalStatus, setApprovalStatus] = useState('pending');
  const [payment, setPayment] = useState('');
  const [page, setPage] = useState(1);
  const [done, setDone] = useState(null);

  const query = { approvalStatus, payment: payment || undefined, page, pageSize: PAGE_SIZE };
  const list = useAsync(() => platformService.schools.list(query), JSON.stringify(query));

  const onDone = (school) => {
    setDone(school ? `${school.name} is now ${APPROVAL_STATUS[school.approvalStatus]?.label.toLowerCase() ?? school.approvalStatus}.` : null);
    list.reload();
  };

  return (
    <div className={styles.page}>
      <PageHeader icon={getIcon(MODULE.icon)} title={MODULE.title} description={MODULE.description} />

      {done && <Notification type="success" onClose={() => setDone(null)}>{done}</Notification>}

      <Card>
        <div className={styles.chips} role="tablist" aria-label="Registration status">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={approvalStatus === t.value}
              className={cx(styles.chip, approvalStatus === t.value && styles.chipActive)}
              onClick={() => { setApprovalStatus(t.value); setPage(1); }}
            >
              {t.label}
              {approvalStatus === t.value && list.data && <span className={styles.chipCount}>{formatNumber(list.data.total)}</span>}
            </button>
          ))}
        </div>
        <div className={styles.filters}>
          <Select
            label="Payment"
            placeholder="Any payment state"
            value={payment}
            onChange={(e) => { setPayment(e.target.value); setPage(1); }}
            options={Object.entries(PLATFORM_PAYMENT_FILTERS).map(([value, label]) => ({ value, label }))}
          />
        </div>

        {list.loading && !list.data ? (
          <LoadingSpinner label="Loading registrations…" />
        ) : list.error ? (
          <LoadError error={list.error} onRetry={list.reload} what="registrations" />
        ) : (
          <>
            <DataTable
              caption="School registrations"
              empty={approvalStatus === 'pending' ? 'No registrations are waiting for review.' : 'Nothing here yet.'}
              rows={list.data.schools}
              columns={[
                {
                  key: 'name', header: 'School', primary: true,
                  render: (r) => (
                    <span className={styles.cellMain}>
                      <Link to={`/platform/schools/${r.id}`}>{r.name}</Link>
                      <span className={styles.cellSub}>{r.code.toUpperCase()} · {SCHOOL_TYPE_LABELS[r.type] ?? r.type}</span>
                      <span className={styles.cellSub}>{[r.email, r.phone].filter(Boolean).join(' · ')}</span>
                    </span>
                  ),
                },
                { key: 'createdAt', header: 'Registered', render: (r) => formatDate(r.createdAt) },
                {
                  key: 'plan', header: 'Plan',
                  render: (r) => r.latestSubscription
                    ? (
                      <span className={styles.cellMain}>
                        <span>{r.latestSubscription.plan?.name}</span>
                        <span className={styles.cellSub}>
                          {r.latestSubscription.isTrial
                            ? 'Chose the free trial: nothing to pay'
                            : `Paying first month: ${formatCents(r.latestSubscription.amountCents, r.latestSubscription.currency)} due`}
                        </span>
                      </span>
                    )
                    : <span className={styles.muted}>—</span>,
                },
                { key: 'payment', header: 'Payment', render: (r) => <PaymentState school={r} /> },
                { key: 'approval', header: 'Decision', render: (r) => <StatusBadge map={APPROVAL_STATUS} value={r.approvalStatus} /> },
                {
                  key: 'actions', header: '', align: 'right',
                  render: (r) => (
                    <span className={styles.rowActions}>
                      <Button size="sm" variant="ghost" to={`/platform/schools/${r.id}`} iconRight={ArrowUpRight}>Review</Button>
                      {r.approvalStatus === 'pending' && (
                        <SchoolActions size="sm" school={r} currency={r.latestSubscription?.currency} onDone={onDone} />
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
