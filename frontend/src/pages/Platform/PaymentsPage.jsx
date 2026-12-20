import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PAYMENT_VERIFICATION_STATUSES, getPlatformModule } from '@smc/shared';
import { useAsync } from '../../hooks/useAsync.js';
import { platformService } from '../../services/platformService.js';
import { invoiceSummary } from '../../utils/billing.js';
import { formatCents, formatDate, formatDateTime, formatNumber, fullName } from '../../utils/format.js';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS } from '../../utils/status.js';
import { getIcon } from '../../utils/icons.js';
import { cx } from '../../utils/cx.js';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import LoadError from './components/LoadError.jsx';
import PaymentActions from './components/PaymentActions.jsx';
import styles from './Platform.module.css';

const MODULE = getPlatformModule('platform-payments');
const PAGE_SIZE = 25;
const TABS = [
  { value: 'pending', label: 'Awaiting verification' },
  { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' },
  { value: '', label: 'All payments' },
];

/** Subscription payments submitted by schools: verify or reject pending ones, and browse the history. */
export default function PaymentsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('status');
  const status = raw === null ? 'pending' : PAYMENT_VERIFICATION_STATUSES.includes(raw) ? raw : '';
  const [page, setPage] = useState(1);
  const [done, setDone] = useState(null);

  const query = { status: status || undefined, page, pageSize: PAGE_SIZE };
  const list = useAsync(() => platformService.payments.list(query), JSON.stringify(query));

  const onDone = (payment) => {
    setDone(`Payment ${payment.reference} ${payment.status === 'verified' ? 'verified' : 'rejected'}.`);
    list.reload();
  };

  return (
    <div className={styles.page}>
      <PageHeader icon={getIcon(MODULE.icon)} title={MODULE.title} description={MODULE.description} />

      {done && <Notification type="success" onClose={() => setDone(null)}>{done}</Notification>}

      <Card>
        <div className={styles.chips} role="tablist" aria-label="Payment status">
          {TABS.map((t) => (
            <button
              key={t.label}
              type="button"
              role="tab"
              aria-selected={status === t.value}
              className={cx(styles.chip, status === t.value && styles.chipActive)}
              onClick={() => { setParams({ status: t.value }, { replace: true }); setPage(1); }}
            >
              {t.label}
              {status === t.value && list.data && <span className={styles.chipCount}>{formatNumber(list.data.total)}</span>}
            </button>
          ))}
        </div>

        {list.loading && !list.data ? (
          <LoadingSpinner label="Loading payments…" />
        ) : list.error ? (
          <LoadError error={list.error} onRetry={list.reload} what="payments" />
        ) : (
          <>
            <DataTable
              caption="Subscription payments"
              empty={status === 'pending' ? 'No payments are waiting for verification.' : 'No payments here.'}
              rows={list.data.payments}
              columns={[
                {
                  key: 'school', header: 'School', primary: true,
                  render: (p) => (
                    <span className={styles.cellMain}>
                      <Link to={`/platform/schools/${p.school.id}`}>{p.school.name}</Link>
                      <span className={styles.cellSub}>{p.subscription?.plan?.name} · {formatCents(p.subscription?.amountCents, p.subscription?.currency)} due · {invoiceSummary(p.subscription)}</span>
                    </span>
                  ),
                },
                {
                  key: 'reference', header: 'Reference',
                  render: (p) => (
                    <span className={styles.cellMain}>
                      <span>{p.reference}</span>
                      <span className={styles.cellSub}>
                        {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                        {p.proofUrl && <> · <a href={p.proofUrl} target="_blank" rel="noreferrer noopener">Proof</a></>}
                      </span>
                      {p.note && <span className={styles.cellSub}>“{p.note}”</span>}
                    </span>
                  ),
                },
                { key: 'amount', header: 'Amount', align: 'right', render: (p) => <span className={styles.tabular}>{formatCents(p.amountCents, p.currency)}</span> },
                {
                  key: 'dates', header: 'Paid / submitted',
                  render: (p) => (
                    <span className={styles.cellMain}>
                      <span>{formatDate(p.paidAt)}</span>
                      <span className={styles.cellSub}>{formatDateTime(p.createdAt)}</span>
                    </span>
                  ),
                },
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
                { key: 'actions', header: '', align: 'right', render: (p) => <PaymentActions payment={p} onDone={onDone} /> },
              ]}
            />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
