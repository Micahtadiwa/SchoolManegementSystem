import { Link } from 'react-router';
import { Download, HandCoins, Receipt } from 'lucide-react';
import { FEE_PAYMENT_METHODS, FEE_PAYMENT_METHOD_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { PerCurrency } from './components/FeeBits.jsx';
import { exportRows, money, plainAmount, useDebounced, useFeeOptions, useUrlFilters } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/receipts: every payment received, searchable by receipt number, reference or student. */
export default function ReceiptsPage() {
  const [f, setF] = useUrlFilters(['q', 'method', 'currency', 'from', 'to', 'page']);
  const opts = useFeeOptions('');
  const q = useDebounced(f.q);
  const page = Number(f.page) || 1;
  const query = { q: q || undefined, method: f.method || undefined, currency: f.currency || undefined, from: f.from || undefined, to: f.to || undefined, page, pageSize: 50 };
  const list = useAsync(() => feeService.payments(query), JSON.stringify(query));
  const d = list.data;

  const exportCsv = () => exportRows('receipts.csv',
    ['Receipt', 'Date', 'Student', 'Admission no.', 'Currency', 'Amount', 'Method', 'Reference', 'Received by', 'Invoices', 'Reversed', 'Reversal reason'],
    d.payments.map((p) => [p.receiptNumber, p.paidAt, p.student.name, p.student.admissionNumber, p.currency, plainAmount(p.amountCents), p.methodLabel, p.reference ?? '', p.receivedBy ?? '', p.allocations.map((a) => a.invoiceNumber).join(' '), p.voided ? 'yes' : '', p.voidReason ?? '']));

  return (
    <FeesFrame title="Receipts" description="One receipt per payment. Reversed payments stay listed, marked reversed, so the record is complete." actions={<Button variant="primary" icon={HandCoins} to="/fees/payments/new">Record payment</Button>}>
      <div className={styles.filters}>
        <Input className={styles.grow} label="Search" placeholder="Receipt number, reference, student or admission number" value={f.q} onChange={(e) => setF({ q: e.target.value, page: '' })} />
        <Select label="Method" value={f.method} placeholder="Any method" options={FEE_PAYMENT_METHODS.map((m) => ({ value: m, label: FEE_PAYMENT_METHOD_LABELS[m] }))} onChange={(e) => setF({ method: e.target.value, page: '' })} />
        {opts.data?.currencies.length > 1 && <Select label="Currency" value={f.currency} placeholder="All currencies" options={opts.data.currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => setF({ currency: e.target.value, page: '' })} />}
        <Input label="From" type="date" value={f.from} onChange={(e) => setF({ from: e.target.value, page: '' })} />
        <Input label="To" type="date" value={f.to} onChange={(e) => setF({ to: e.target.value, page: '' })} />
      </div>
      {!d ? (list.error ? <Notification type="error">{list.error.message}</Notification> : <LoadingSpinner block label="Loading receipts…" />) : !d.payments.length ? (
        <EmptyState icon={Receipt} title="No receipts found">{f.q || f.method || f.from || f.to ? 'Change the search or filters.' : 'Receipts appear here as payments are recorded.'}</EmptyState>
      ) : (
        <>
          <div className={styles.money}>
            <div className={styles.moneyCard}><span>Received (not reversed)</span><strong><PerCurrency rows={d.totals} field="receivedCents" /></strong><small>{d.totals.reduce((s, t) => s + t.count, 0)} payments</small></div>
          </div>
          <Card padded={false} title={`${d.total} receipt${d.total === 1 ? '' : 's'}`} actions={<Button size="sm" variant="ghost" icon={Download} onClick={exportCsv}>CSV</Button>}>
            <DataTable
              columns={[
                { key: 'no', header: 'Receipt', primary: true, render: (p) => <span className={styles.cellMain}><Link className={styles.link} to={`/fees/receipts/${p.id}`}>{p.receiptNumber}</Link><span className={styles.small}>{p.allocations.map((a) => a.invoiceNumber).join(', ')}</span></span> },
                { key: 'date', header: 'Date', render: (p) => p.paidAt },
                { key: 'student', header: 'Student', render: (p) => <span className={styles.cellMain}><span>{p.student.name}</span><span className={styles.small}>{p.student.admissionNumber}</span></span> },
                { key: 'method', header: 'Method', render: (p) => <span className={styles.cellMain}><span>{p.methodLabel}</span>{p.reference && <span className={styles.small}>{p.reference}</span>}</span> },
                { key: 'by', header: 'Received by', render: (p) => p.receivedBy ?? '—' },
                { key: 'amount', header: 'Amount', align: 'right', render: (p) => <span className={styles.num}>{p.voided ? <s>{money(p.amountCents, p.currency)}</s> : money(p.amountCents, p.currency)}</span> },
                { key: 'state', header: '', render: (p) => (p.voided ? <Badge tone="neutral" dot>Reversed</Badge> : null) },
              ]}
              rows={d.payments}
            />
            {d.total > d.pageSize && (
              <div className={styles.pager}>
                <span className={styles.muted}>Page {page} of {Math.ceil(d.total / d.pageSize)}</span>
                <span className={styles.actions}>
                  <Button size="sm" disabled={page <= 1} onClick={() => setF({ page: String(page - 1) })}>Previous</Button>
                  <Button size="sm" disabled={page * d.pageSize >= d.total} onClick={() => setF({ page: String(page + 1) })}>Next</Button>
                </span>
              </div>
            )}
          </Card>
        </>
      )}
    </FeesFrame>
  );
}
