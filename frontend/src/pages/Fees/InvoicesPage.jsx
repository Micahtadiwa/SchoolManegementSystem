import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Download, FilePlus2, FileText, Send } from 'lucide-react';
import { INVOICE_STATUSES, INVOICE_STATUS_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { InvoiceStatusBadge, PerCurrency } from './components/FeeBits.jsx';
import { exportRows, money, plainAmount, termOptions, useDebounced, useFeeOptions, useUrlFilters, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/invoices: search and filter invoices; issue drafts in bulk. */
export default function InvoicesPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'level', 'status', 'currency', 'q', 'page']);
  const opts = useFeeOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const q = useDebounced(f.q);
  const page = Number(f.page) || 1;
  const query = { academicYearId: year?.id, termId: f.term || undefined, classId: f.class || undefined, levelId: f.level || undefined, status: f.status || undefined, currency: f.currency || undefined, q: q || undefined, page, pageSize: 50 };
  const list = useAsync(() => (o ? feeService.invoices(query) : Promise.resolve(null)), o ? JSON.stringify(query) : 'wait');
  const [picked, setPicked] = useState(() => new Set());
  const location = useLocation();
  const [notice, setNotice] = useState(location.state?.notice ?? null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const d = list.data;
  const drafts = (d?.invoices ?? []).filter((i) => i.status === 'draft');
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await feeService.issueInvoices([...picked]);
      setNotice(`${r.issued} invoice${r.issued === 1 ? '' : 's'} issued${r.notified ? `; ${r.notified} family account${r.notified === 1 ? '' : 's'} notified` : ''}.${r.warning ? ` ${r.warning}` : ''}`);
      setPicked(new Set());
      list.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const exportCsv = () => exportRows(`invoices-${year?.name ?? ''}.csv`,
    ['Invoice', 'Student', 'Admission no.', 'Class', 'Term', 'Currency', 'Total', 'Paid', 'Adjustments', 'Balance', 'Issue date', 'Due date', 'Status'],
    d.invoices.map((i) => [i.invoiceNumber, i.student.name, i.student.admissionNumber, i.class?.name ?? '', i.term?.name ?? '', i.currency, plainAmount(i.totalCents), plainAmount(i.amountPaidCents), plainAmount(i.adjustmentCents), plainAmount(i.balanceCents), i.issueDate ?? '', i.dueDate ?? '', i.statusLabel]),
  );

  return (
    <FeesFrame title="Invoices" description="Every invoice has its own number. Drafts can be checked and changed; issued invoices are never edited or deleted, only cancelled with a reason."
      actions={<><Button variant="primary" icon={FilePlus2} to="/fees/invoices/generate">Generate invoices</Button><Button variant="secondary" to="/fees/invoices/new">Single invoice</Button></>}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && <Notification type="error" onClose={() => setError(null)}>{error}</Notification>}
      {o && (
        <div className={styles.filters}>
          <Input className={styles.grow} label="Search" placeholder="Invoice number, student or admission number" value={f.q} onChange={(e) => setF({ q: e.target.value, page: '' })} />
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '', page: '' })} />
          <Select label="Term" value={f.term} placeholder="All terms" options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, page: '' })} />
          <Select label="Grade" value={f.level} placeholder="All grades" options={o.levels.map((l) => ({ value: String(l.id), label: l.name }))} onChange={(e) => setF({ level: e.target.value, class: '', page: '' })} />
          <Select label="Class" value={f.class} placeholder="All classes" options={o.classes.filter((c) => !f.level || String(c.levelId) === f.level).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => setF({ class: e.target.value, page: '' })} />
          <Select label="Status" value={f.status} placeholder="Any status" options={INVOICE_STATUSES.map((s) => ({ value: s, label: INVOICE_STATUS_LABELS[s] }))} onChange={(e) => setF({ status: e.target.value, page: '' })} />
          {o.currencies.length > 1 && <Select label="Currency" value={f.currency} placeholder="All currencies" options={o.currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => setF({ currency: e.target.value, page: '' })} />}
        </div>
      )}
      {!d ? (list.error || opts.error ? <Notification type="error">{(list.error ?? opts.error).message}</Notification> : <LoadingSpinner block label="Loading invoices…" />) : !d.invoices.length ? (
        <EmptyState icon={FileText} title="No invoices found" actions={<Button variant="primary" to="/fees/invoices/generate">Generate invoices</Button>}>Change the filters, or generate invoices from a fee structure.</EmptyState>
      ) : (
        <>
          {d.totals.length > 0 && (
            <div className={styles.money}>
              <div className={styles.moneyCard}><span>Invoiced</span><strong><PerCurrency rows={d.totals} field="invoicedCents" /></strong></div>
              <div className={styles.moneyCard}><span>Paid</span><strong><PerCurrency rows={d.totals} field="paidCents" /></strong></div>
              <div className={styles.moneyCard}><span>Balance</span><strong><PerCurrency rows={d.totals} field="balanceCents" /></strong><small>Drafts and cancelled invoices not counted</small></div>
            </div>
          )}
          <Card padded={false} title={`${d.total} invoice${d.total === 1 ? '' : 's'}`}
            actions={<span className={styles.actions}>
              {drafts.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked(picked.size === drafts.length ? new Set() : new Set(drafts.map((i) => i.id)))}>{picked.size === drafts.length ? 'Clear selection' : `Select ${drafts.length} draft${drafts.length === 1 ? '' : 's'}`}</Button>}
              {picked.size > 0 && <Button size="sm" variant="primary" icon={Send} loading={busy} onClick={issue}>Issue {picked.size}</Button>}
              <Button size="sm" variant="ghost" icon={Download} onClick={exportCsv}>CSV</Button>
            </span>}>
            <DataTable
              columns={[
                { key: 'pick', header: '', render: (i) => (i.status === 'draft' ? <Checkbox label={<span className="sr-only">Select {i.invoiceNumber}</span>} checked={picked.has(i.id)} onChange={() => toggle(i.id)} /> : null) },
                { key: 'no', header: 'Invoice', primary: true, render: (i) => <span className={styles.cellMain}><Link className={styles.link} to={`/fees/invoices/${i.id}`}>{i.invoiceNumber}</Link><span className={styles.small}>{i.term?.name}{i.isAdditional ? ' · additional' : ''}</span></span> },
                { key: 'student', header: 'Student', render: (i) => <span className={styles.cellMain}><span>{i.student.name}</span><span className={styles.small}>{i.student.admissionNumber} · {i.class?.name ?? '—'}</span></span> },
                { key: 'due', header: 'Due', render: (i) => <span className={styles.cellMain}><span>{i.dueDate ?? '—'}</span>{i.daysOverdue > 0 && <span className={`${styles.small} ${styles.danger}`}>{i.daysOverdue} days overdue</span>}</span> },
                { key: 'total', header: 'Total', align: 'right', render: (i) => <span className={styles.num}>{money(i.totalCents, i.currency)}</span> },
                { key: 'bal', header: 'Balance', align: 'right', render: (i) => <span className={`${styles.num} ${styles.strong}`}>{money(i.balanceCents, i.currency)}</span> },
                { key: 'status', header: 'Status', render: (i) => <InvoiceStatusBadge status={i.status} label={i.statusLabel} /> },
              ]}
              rows={d.invoices}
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
