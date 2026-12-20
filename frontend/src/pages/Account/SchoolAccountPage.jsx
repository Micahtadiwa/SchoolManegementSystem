import { useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { Building2, CreditCard, Mail, MapPin, Phone, RefreshCw, Receipt, Send, Hash, CalendarDays, Gift } from 'lucide-react';
import { SCHOOL_TYPE_LABELS, formatMoney, formatMonths, getModule } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { schoolAccountService } from '../../services/schoolAccountService.js';
import { invoiceLines, invoiceSummary, pricingSummary } from '../../utils/billing.js';
import { formatCents, formatDate, formatDateTime } from '../../utils/format.js';
import {
  APPROVAL_STATUS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS, SCHOOL_STATUS, SUBSCRIPTION_STATUS,
  daysLeft, effectiveSubscriptionStatus,
} from '../../utils/status.js';
import { getIcon } from '../../utils/icons.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SubmitPaymentModal from './SubmitPaymentModal.jsx';
import styles from './SchoolAccountPage.module.css';

const MODULE = getModule('subscription');

const sumCents = (payments, status) =>
  payments.filter((p) => p.status === status).reduce((n, p) => n + p.amountCents, 0);

/**
 * The school admin's view of their school's account ON THE PLATFORM:
 * registration status, free trial, monthly per-user invoices and payments.
 * Only the signed-in admin's own school; the API takes the school from the
 * token and works out every amount.
 */
export default function SchoolAccountPage() {
  const { refreshUser, schoolAccess } = useAuth();
  const location = useLocation();
  const account = useAsync(() => schoolAccountService.get(), 'account');
  const [paying, setPaying] = useState(false);
  const [invoicing, setInvoicing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState(
    location.state?.justRegistered
      ? {
          type: 'success',
          text: `Your school is registered${
            location.state.schoolCode ? `. Your school code is ${location.state.schoolCode.toUpperCase()}: everyone at your school uses it to sign in` : ''
          }. ${
            location.state.startedWithTrial
              ? 'The platform team will review it; your free trial starts as soon as it is approved.'
              : 'Submit your first month’s payment below so the platform team can verify it and approve your school.'
          }`,
        }
      : null,
  );

  const school = account.data?.school;
  const billing = account.data?.billing ?? null;
  const subscriptions = account.data?.subscriptions ?? [];

  const pendingTrial = subscriptions.find((s) => s.status === 'pending_payment' && s.isTrial) ?? null;
  const awaiting = subscriptions.find((s) => s.status === 'pending_payment' && !s.isTrial) ?? null;
  const current = useMemo(
    () => subscriptions.find((s) => s.status === 'active') ?? null,
    [subscriptions],
  );
  const awaitingVerified = awaiting ? sumCents(awaiting.payments, 'verified') : 0;
  const awaitingPending = awaiting ? sumCents(awaiting.payments, 'pending') : 0;
  const balance = awaiting ? awaiting.amountCents - awaitingVerified - awaitingPending : 0;
  // The API recalculates a waiting invoice until a payment is submitted for it.
  const canRecalculate = awaiting && awaitingVerified === 0 && awaitingPending === 0;

  // Re-check the school's status (e.g. after the platform approved it).
  async function checkStatus() {
    setChecking(true);
    try {
      const u = await refreshUser();
      account.reload();
      if (u?.school?.access?.allowed) setMessage({ type: 'success', text: 'Your school is active. All modules are now available.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setChecking(false);
    }
  }

  async function requestInvoice() {
    setInvoicing(true);
    try {
      const sub = await schoolAccountService.renew();
      setMessage({
        type: 'success',
        text: `${awaiting ? 'Invoice updated' : 'Invoice created'}: ${formatMoney(sub.amountCents, sub.currency)} due. Submit the payment so the platform can activate your next month.`,
      });
      account.reload();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setInvoicing(false);
    }
  }

  if (account.loading && !account.data) return <LoadingSpinner block label="Loading your school's account…" />;
  if (account.error) {
    return (
      <Notification type="error" title="Couldn't load your school's account">
        {account.error.message}{' '}
        <Button size="sm" variant="ghost" onClick={account.reload}>Try again</Button>
      </Notification>
    );
  }

  const canRequestInvoice = school.approvalStatus === 'approved' && !awaiting;
  const left = daysLeft(current);

  return (
    <div className={styles.page}>
      <PageHeader
        icon={getIcon(MODULE.icon)}
        eyebrow={school.name}
        title={MODULE.title}
        description={MODULE.description}
        actions={
          <Button icon={RefreshCw} loading={checking} onClick={checkStatus}>Check status</Button>
        }
      />

      {message && <Notification type={message.type} onClose={() => setMessage(null)}>{message.text}</Notification>}

      {/* What to do next */}
      {awaiting ? (
        <Card className={styles.callout}>
          <div className={styles.calloutBody}>
            <div>
              <h2 className={styles.calloutTitle}>
                {awaiting.previousSubscriptionId ? 'Monthly invoice waiting for payment' : 'First month waiting for payment'}
              </h2>
              <p className={styles.calloutText}>
                {formatMoney(awaiting.amountCents, awaiting.currency)} due ({invoiceSummary(awaiting)}).{' '}
                {awaitingPending > 0 && <>{formatMoney(awaitingPending, awaiting.currency)} submitted and awaiting verification. </>}
                {awaitingVerified > 0 && <>{formatMoney(awaitingVerified, awaiting.currency)} verified. </>}
                {school.approvalStatus === 'pending'
                  ? 'Once the payment is verified, the platform team will approve your school.'
                  : 'The month starts as soon as the payment is verified in full.'}
                {canRecalculate && ' Added or removed users? Update the invoice before you pay.'}
              </p>
            </div>
            <div className={styles.calloutActions}>
              {canRecalculate && school.approvalStatus === 'approved' && (
                <Button icon={RefreshCw} loading={invoicing} onClick={requestInvoice}>Update invoice</Button>
              )}
              {balance > 0 && (
                <Button variant="primary" icon={Send} onClick={() => setPaying(true)}>Submit payment</Button>
              )}
            </div>
          </div>
        </Card>
      ) : pendingTrial ? (
        <Card className={styles.callout}>
          <div className={styles.calloutBody}>
            <div>
              <h2 className={styles.calloutTitle}>Free trial waiting for approval</h2>
              <p className={styles.calloutText}>
                Nothing to pay now. Your {formatMonths(pendingTrial.plan?.trialMonths || 1)} free trial starts when the
                platform team approves your school. After the trial: {pricingSummary({ ...pendingTrial, trialMonths: 0 })}{' '}
                Parents are free.
              </p>
            </div>
          </div>
        </Card>
      ) : (
        !schoolAccess.allowed && school.approvalStatus === 'rejected' && (
          <Notification type="error" title="Registration not approved">
            {school.rejectionReason ?? 'Please contact the platform team.'}
          </Notification>
        )
      )}

      <div className={styles.grid}>
        <Card title="School" icon={Building2}>
          <div className={styles.badges}>
            <StatusBadge map={APPROVAL_STATUS} value={school.approvalStatus} />
            <StatusBadge map={SCHOOL_STATUS} value={school.status} />
          </div>
          <DetailList
            items={[
              { label: 'School code', value: <code>{school.code.toUpperCase()}</code>, icon: Hash },
              { label: 'Type', value: SCHOOL_TYPE_LABELS[school.type], icon: Building2 },
              { label: 'Registered', value: formatDate(school.createdAt), icon: CalendarDays },
              { label: 'Address', value: school.address, icon: MapPin },
              { label: 'Phone', value: school.phone, icon: Phone },
              { label: 'Email', value: school.email, icon: Mail },
              ...(school.approvedAt ? [{ label: 'Approved', value: formatDate(school.approvedAt), icon: CalendarDays }] : []),
              ...(school.suspendedAt
                ? [{ label: 'Suspended', value: `${formatDate(school.suspendedAt)} — ${school.suspensionReason ?? ''}`, icon: CalendarDays }]
                : []),
            ]}
          />
        </Card>

        <Card title="Current subscription" icon={current?.isTrial ? Gift : CreditCard}>
          {current ? (
            <DetailList
              items={[
                { label: 'Plan', value: current.plan?.name },
                { label: 'Status', value: <StatusBadge map={SUBSCRIPTION_STATUS} value={effectiveSubscriptionStatus(current)} /> },
                { label: 'Period', value: `${formatDate(current.startDate)} – ${formatDate(current.endDate)}` },
                {
                  label: 'Time left',
                  value: left === null ? null : left < 0 ? `Ended ${-left} day${left === -1 ? '' : 's'} ago` : `${left} day${left === 1 ? '' : 's'}`,
                },
                current.isTrial
                  ? { label: 'Amount', value: 'Free' }
                  : { label: 'Amount', value: `${formatMoney(current.amountCents, current.currency)} (${invoiceSummary(current)})` },
              ]}
            />
          ) : (
            <p className={styles.muted}>
              {school.approvalStatus === 'pending'
                ? 'Your subscription starts when the platform approves your school.'
                : 'No active subscription.'}
            </p>
          )}
        </Card>
      </div>

      {school.approvalStatus === 'approved' && billing && (
        <Card
          title={awaiting ? 'If you updated the invoice now' : "Next month's bill"}
          subtitle={`${pricingSummary({ ...billing.plan, trialMonths: 0 })} Parents are free.`}
          icon={Receipt}
          actions={
            canRequestInvoice && (
              <Button size="sm" variant="primary" icon={Receipt} loading={invoicing} onClick={requestInvoice}>
                Create invoice
              </Button>
            )
          }
        >
          <BillingBreakdown billing={billing} />
          {current && !awaiting && (
            <p className={styles.muted}>
              Create the invoice and pay it before {formatDate(current.endDate)} so your next month starts the day after.
            </p>
          )}
        </Card>
      )}

      <Card title="Subscription history" subtitle="The free trial and every month, with its payments">
        {subscriptions.length === 0 ? (
          <p className={styles.muted}>No subscriptions yet.</p>
        ) : (
          <div className={styles.history}>
            {subscriptions.map((s) => (
              <section key={s.id} className={styles.historyItem}>
                <header className={styles.historyHead}>
                  <div>
                    <strong>{s.isTrial ? 'Free trial' : `${s.plan?.name} · ${formatMoney(s.amountCents, s.currency)}`}</strong>
                    <span className={styles.muted}>
                      {!s.isTrial && ` · ${invoiceSummary(s)}`}
                      {s.startDate ? ` · ${formatDate(s.startDate)} – ${formatDate(s.endDate)}` : ` · created ${formatDate(s.createdAt)}`}
                    </span>
                  </div>
                  <StatusBadge map={SUBSCRIPTION_STATUS} value={effectiveSubscriptionStatus(s)} />
                </header>
                {!s.isTrial && (
                  <DataTable
                    caption={`Payments for ${s.plan?.name}`}
                    empty="No payments submitted."
                    rows={s.payments}
                    columns={[
                      { key: 'paidAt', header: 'Paid on', render: (p) => formatDate(p.paidAt) },
                      { key: 'reference', header: 'Reference', primary: true },
                      { key: 'method', header: 'Method', render: (p) => PAYMENT_METHOD_LABELS[p.method] ?? p.method },
                      { key: 'amount', header: 'Amount', align: 'right', render: (p) => formatCents(p.amountCents, p.currency) },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (p) => (
                          <span className={styles.statusCell}>
                            <StatusBadge map={PAYMENT_STATUS} value={p.status} />
                            {p.rejectionReason && <span className={styles.reason}>{p.rejectionReason}</span>}
                            {p.reviewedAt && <span className={styles.muted}>{formatDateTime(p.reviewedAt)}</span>}
                          </span>
                        ),
                      },
                    ]}
                  />
                )}
              </section>
            ))}
          </div>
        )}
      </Card>

      <SubmitPaymentModal
        open={paying}
        onClose={() => setPaying(false)}
        subscription={awaiting}
        balanceCents={balance}
        onSubmit={async (payment) => {
          await schoolAccountService.submitPayment(payment);
          setMessage({ type: 'success', text: 'Payment submitted. The platform team will verify it shortly.' });
          account.reload();
        }}
      />
    </div>
  );
}

/** The next invoice worked out by the API: line items and total. */
function BillingBreakdown({ billing }) {
  const lines = invoiceLines(billing);
  return (
    <div className={styles.bill}>
      {lines.length === 0 ? (
        <p className={styles.muted}>No billable users yet.</p>
      ) : (
        lines.map((l) => (
          <div key={l.key} className={styles.billRow}>
            <span>{l.label}</span>
            <span className={styles.billAmount}>{formatMoney(l.amountCents, billing.currency)}</span>
          </div>
        ))
      )}
      {billing.freeParentCount > 0 && (
        <div className={styles.billRow}>
          <span>{billing.freeParentCount} parent{billing.freeParentCount === 1 ? '' : 's'} (free)</span>
          <span className={styles.billAmount}>{formatMoney(0, billing.currency)}</span>
        </div>
      )}
      <div className={`${styles.billRow} ${styles.billTotal}`}>
        <span>Total for one month</span>
        <span className={styles.billAmount}>{formatMoney(billing.amountCents, billing.currency)}</span>
      </div>
    </div>
  );
}
