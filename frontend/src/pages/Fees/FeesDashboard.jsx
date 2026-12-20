import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, CircleDashed, FileText, HandCoins, RotateCcw, Users } from 'lucide-react';
import { INVOICE_STATUSES, INVOICE_STATUS_LABELS, PAYMENT_STATES, PAYMENT_STATE_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { InvoiceStatusBadge } from './components/FeeBits.jsx';
import { money, termOptions, useFeeOptions, useUrlFilters, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

/** /fees for admins and bursars: money per currency, students by payment status, collections, recent payments, overdue. */
export default function FeesDashboard() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'level', 'status', 'pay', 'from', 'to']);
  const opts = useFeeOptions(f.year);
  const o = opts.data;
  const query = { academicYearId: f.year || undefined, termId: f.term || undefined, classId: f.class || undefined, levelId: f.level || undefined, status: f.status || undefined, paymentState: f.pay || undefined, from: f.from || undefined, to: f.to || undefined };
  const dash = useAsync(() => feeService.dashboard(query), JSON.stringify(query));
  const d = dash.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));

  let body;
  if (dash.loading && !d) body = <LoadingSpinner block label="Loading fees…" />;
  else if (dash.error) body = <Notification type="error" title="Fees could not be loaded">{dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button></Notification>;
  else if (!d.year) body = <EmptyState icon={FileText} title="No academic year yet">Create a year with terms and classes under Classes &amp; Subjects first.</EmptyState>;
  else if (!d.invoices.total && !d.invoices.drafts) {
    body = (
      <EmptyState icon={FileText} title="No invoices yet" actions={<><Button to="/fees/structures/new" variant="primary">Set up a fee structure</Button><Button to="/fees/invoices/generate" variant="secondary">Generate invoices</Button></>}>
        Add your fee items and a fee structure for each grade and term, then generate invoices for the students.
      </EmptyState>
    );
  } else {
    const s = d.students;
    const months = d.collectionsByMonth;
    body = (
      <>
        {d.totals.map((t) => (
          <section key={t.currency} className={styles.tight} aria-label={`Totals in ${t.currency}`}>
            <h2 className={styles.currencyHead}>{t.currency}{d.totals.length > 1 && <span className={styles.small}>Shown separately: currencies are never added together</span>}</h2>
            <div className={styles.money}>
              <div className={styles.moneyCard}><span>Invoiced</span><strong>{money(t.invoicedCents, t.currency)}</strong>{t.adjustedCents > 0 && <small>{money(t.adjustedCents, t.currency)} discounts &amp; waivers</small>}</div>
              <div className={styles.moneyCard}><span>Received</span><strong className={styles.ok}>{money(t.receivedCents, t.currency)}</strong>{(f.from || f.to) && <small>In the chosen dates</small>}</div>
              <div className={styles.moneyCard}><span>Outstanding</span><strong>{money(t.outstandingCents, t.currency)}</strong></div>
              <div className={styles.moneyCard}><span>Overdue</span><strong className={t.overdueCents ? styles.danger : undefined}>{money(t.overdueCents, t.currency)}</strong><small>{t.overdueInvoices} invoice{t.overdueInvoices === 1 ? '' : 's'}</small></div>
            </div>
          </section>
        ))}
        <div className={styles.stats}>
          <DashboardCard icon={Users} label="Students with a balance" value={s.withBalance} tone="accent" to="/fees/balances" />
          <DashboardCard icon={CheckCircle2} label={PAYMENT_STATE_LABELS.paid} value={s.paid} tone="success" />
          <DashboardCard icon={CircleDashed} label={PAYMENT_STATE_LABELS.partial} value={s.partial} tone="primary" />
          <DashboardCard icon={AlertTriangle} label={PAYMENT_STATE_LABELS.unpaid} value={s.unpaid} tone="neutral" to="/fees/balances?state=unpaid" />
          <DashboardCard icon={FileText} label="Invoices" value={d.invoices.total} note={d.invoices.drafts ? `${d.invoices.drafts} draft${d.invoices.drafts === 1 ? '' : 's'} not issued` : 'All issued'} tone="neutral" to="/fees/invoices" />
        </div>
        <div className={styles.grid2}>
          <Card title="Outstanding invoices" subtitle="Most overdue first" padded={false} actions={<Button size="sm" variant="ghost" to="/fees/balances">All balances</Button>}>
            <DataTable
              columns={[
                { key: 'student', header: 'Student', primary: true, render: (i) => <span className={styles.cellMain}><Link className={styles.link} to={`/fees/invoices/${i.id}`}>{i.student.name}</Link><span className={styles.small}>{i.invoiceNumber} · {i.class?.name ?? '—'}</span></span> },
                { key: 'due', header: 'Due', render: (i) => <span className={styles.cellMain}><span>{i.dueDate ?? '—'}</span>{i.daysOverdue > 0 && <span className={`${styles.small} ${styles.danger}`}>{i.daysOverdue} days overdue</span>}</span> },
                { key: 'status', header: 'Status', render: (i) => <InvoiceStatusBadge status={i.status} label={i.statusLabel} /> },
                { key: 'balance', header: 'Balance', align: 'right', render: (i) => <span className={styles.num}>{money(i.balanceCents, i.currency)}</span> },
              ]}
              rows={d.outstanding}
              empty="Nothing outstanding in these filters."
            />
          </Card>
          <div className={styles.stack}>
            <Card title="Collections by month">
              {months.length ? <CollectionBars months={months} currencies={d.totals.map((t) => t.currency)} /> : <p className={styles.muted}>No payments yet.</p>}
            </Card>
            <Card title="Invoices by status">
              <ul className={styles.bars}>
                {d.invoices.byStatus.map((b) => (
                  <li key={b.status}><InvoiceStatusBadge status={b.status} label={b.label} /><span className={styles.track}><span className={styles.fill} style={{ width: `${(b.count / Math.max(1, d.invoices.total)) * 100}%` }} /></span><span className={styles.barValue}>{b.count}</span></li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
        <Card title="Recent payments" padded={false} actions={<Button size="sm" variant="ghost" to="/fees/receipts">All receipts</Button>}>
          <DataTable
            columns={[
              { key: 'receipt', header: 'Receipt', primary: true, render: (p) => <Link className={styles.link} to={`/fees/receipts/${p.id}`}>{p.receiptNumber}</Link> },
              { key: 'student', header: 'Student', render: (p) => p.student.name },
              { key: 'date', header: 'Date', render: (p) => p.paidAt },
              { key: 'method', header: 'Method', render: (p) => p.methodLabel },
              { key: 'by', header: 'Received by', render: (p) => p.receivedBy ?? '—' },
              { key: 'amount', header: 'Amount', align: 'right', render: (p) => <span className={styles.num}>{money(p.amountCents, p.currency)}</span> },
            ]}
            rows={d.recentPayments}
            empty="No payments recorded yet."
          />
        </Card>
      </>
    );
  }

  return (
    <FeesFrame actions={<><Button variant="primary" icon={HandCoins} to="/fees/payments/new">Record payment</Button><Button variant="secondary" to="/fees/invoices/generate">Generate invoices</Button></>}>
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '' })} />
          <Select label="Term" value={f.term} placeholder="All terms" options={termOptions(year)} onChange={(e) => setF({ term: e.target.value })} />
          <Select label="Grade" value={f.level} placeholder="All grades" options={o.levels.map((l) => ({ value: String(l.id), label: l.name }))} onChange={(e) => setF({ level: e.target.value, class: '' })} />
          <Select label="Class" value={f.class} placeholder="All classes" options={o.classes.filter((c) => !f.level || String(c.levelId) === f.level).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => setF({ class: e.target.value })} />
          <Select label="Invoice status" value={f.status} placeholder="Any status" options={INVOICE_STATUSES.filter((x) => x !== 'draft' && x !== 'cancelled').map((x) => ({ value: x, label: INVOICE_STATUS_LABELS[x] }))} onChange={(e) => setF({ status: e.target.value })} />
          <Select label="Payment status" value={f.pay} placeholder="Any" options={PAYMENT_STATES.map((x) => ({ value: x, label: PAYMENT_STATE_LABELS[x] }))} onChange={(e) => setF({ pay: e.target.value })} />
          <Input label="Paid from" type="date" value={f.from} onChange={(e) => setF({ from: e.target.value })} />
          <Input label="Paid to" type="date" value={f.to} onChange={(e) => setF({ to: e.target.value })} />
        </div>
      )}
      {body}
    </FeesFrame>
  );
}

/** Small horizontal bars per month and currency; values always written next to the bar. */
function CollectionBars({ months, currencies }) {
  return (
    <div className={styles.stack}>
      {currencies.map((cur) => {
        const rows = months.map((m) => ({ month: m.month, cents: m.byCurrency[cur] ?? 0 }));
        const max = Math.max(1, ...rows.map((r) => r.cents));
        if (!rows.some((r) => r.cents)) return null;
        return (
          <div key={cur} className={styles.tight}>
            {currencies.length > 1 && <strong className={styles.small}>{cur}</strong>}
            <ul className={styles.bars}>
              {rows.map((r) => (
                <li key={r.month}>
                  <span>{new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${r.month}-01T00:00:00Z`))}</span>
                  <span className={styles.track}><span className={styles.fill} style={{ width: `${(r.cents / max) * 100}%` }} /></span>
                  <span className={styles.barValue}>{money(r.cents, cur)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
