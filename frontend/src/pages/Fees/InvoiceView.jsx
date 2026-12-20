import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BadgePercent, HandCoins, Pencil, Printer, Send, Trash2, XCircle } from 'lucide-react';
import { ADJUSTMENT_KINDS, ADJUSTMENT_KIND_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { AdjustmentStatusBadge, AmountInput, DocumentHead, InvoiceStatusBadge, docStyles as d } from './components/FeeBits.jsx';
import { inputToCents, money } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/invoices/:id: print-ready invoice; staff actions around it. Families see issued invoices of their own children. */
export default function InvoiceView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const res = useAsync(() => feeService.invoice(id), id);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (res.loading && !res.data) return <FeesFrame title="Invoice"><LoadingSpinner block label="Loading invoice…" /></FeesFrame>;
  if (res.error) return <FeesFrame title="Invoice"><Notification type="error">{res.error.message}</Notification></FeesFrame>;
  const { invoice: inv, branding: b, school, history, access: a } = res.data;
  const draft = inv.storedStatus === 'draft';
  const open = !draft && inv.storedStatus !== 'cancelled' && inv.balanceCents > 0;
  const staff = a.isStaff;
  const done = (msg) => { setModal(null); setNotice(msg); res.reload(); };

  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await feeService.issueInvoices([inv.id]);
      done(`Invoice issued${r.notified ? `; ${r.notified} family account${r.notified === 1 ? '' : 's'} notified` : ''}.${r.warning ? ` ${r.warning}` : ''}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FeesFrame title={inv.invoiceNumber} description={`${inv.student.name} · ${inv.term?.name ?? ''}${inv.academicYear ? `, ${inv.academicYear.name}` : ''}`}
      actions={<>
        <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>
        {staff && open && <Button variant="primary" icon={HandCoins} to={`/fees/payments/new?student=${inv.student.id}&invoice=${inv.id}`}>Record payment</Button>}
        {staff && draft && <Button variant="primary" icon={Send} loading={busy} onClick={issue}>Issue</Button>}
        {!staff && <Button variant="ghost" to={`/fees/statements/${inv.student.id}`}>Statement</Button>}
      </>}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && <Notification type="error" onClose={() => setError(null)}>{error}</Notification>}
      {staff && (
        <div className={`${styles.actions} noPrint`}>
          {draft && <Button size="sm" variant="ghost" icon={Pencil} to={`/fees/invoices/${inv.id}/edit`}>Edit draft</Button>}
          {draft && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setModal('delete')}>Delete draft</Button>}
          {open && <Button size="sm" variant="ghost" icon={BadgePercent} onClick={() => setModal('adjust')}>Discount, bursary or waiver</Button>}
          {!draft && inv.storedStatus !== 'cancelled' && a.canApprove && <Button size="sm" variant="ghost" icon={XCircle} onClick={() => setModal('cancel')}>Cancel invoice</Button>}
          <Button size="sm" variant="ghost" to={`/fees/statements/${inv.student.id}`}>Student statement</Button>
        </div>
      )}

      <article className={d.paper} style={{ '--doc-primary': b.colors.primary, '--doc-on-primary': b.colors.onPrimary }}>
        <DocumentHead branding={b} school={school} title={draft ? 'Draft invoice' : 'Invoice'} number={inv.invoiceNumber} />
        {inv.storedStatus === 'cancelled' && <span className={d.stamp}>Cancelled</span>}
        <dl className={d.facts}>
          <div><dt>Student</dt><dd>{inv.student.name}</dd></div>
          <div><dt>Admission no.</dt><dd>{inv.student.admissionNumber}</dd></div>
          <div><dt>Class</dt><dd>{inv.class?.name ?? '—'}</dd></div>
          <div><dt>Term</dt><dd>{inv.term?.name ?? '—'}{inv.academicYear ? `, ${inv.academicYear.name}` : ''}</dd></div>
          <div><dt>Issue date</dt><dd>{inv.issueDate ?? '—'}</dd></div>
          <div><dt>Due date</dt><dd>{inv.dueDate ?? '—'}</dd></div>
        </dl>
        <table className={d.lines}>
          <thead><tr><th>Description</th><th className={d.num}>Amount ({inv.currency})</th></tr></thead>
          <tbody>
            {inv.items.map((l) => <tr key={l.id}><td>{l.description}{l.isOptional && <span className={d.sub}>Optional charge</span>}</td><td className={d.num}>{money(l.amountCents, inv.currency)}</td></tr>)}
          </tbody>
          <tfoot>
            <tr><td>Total</td><td className={d.num}>{money(inv.totalCents, inv.currency)}</td></tr>
            {inv.adjustmentCents > 0 && <tr><td>Discounts, bursaries and waivers</td><td className={d.num}>− {money(inv.adjustmentCents, inv.currency)}</td></tr>}
            <tr><td>Paid</td><td className={d.num}>− {money(inv.amountPaidCents, inv.currency)}</td></tr>
            <tr className={d.strong}><td>Balance due</td><td className={d.num}>{money(inv.balanceCents, inv.currency)}</td></tr>
          </tfoot>
        </table>
        {inv.payments.length > 0 && (
          <table className={d.lines}>
            <thead><tr><th>Payment</th><th>Date</th><th className={d.num}>Amount</th></tr></thead>
            <tbody>{inv.payments.map((p) => <tr key={p.id}><td>{p.receiptNumber}{p.voided && <span className={d.sub}>Reversed: not counted</span>}</td><td>{p.paidAt}</td><td className={d.num}>{p.voided ? <s>{money(p.amountCents, inv.currency)}</s> : money(p.amountCents, inv.currency)}</td></tr>)}</tbody>
          </table>
        )}
        {inv.note && <p className={d.note}>{inv.note}</p>}
        {inv.cancelReason && <p className={d.note}>Cancelled{inv.cancelledBy ? ` by ${inv.cancelledBy}` : ''}: {inv.cancelReason}</p>}
        <footer className={d.foot}><span>{b.footerText ?? ''}</span><span>Status: {inv.statusLabel}{inv.daysOverdue > 0 ? ` (${inv.daysOverdue} days overdue)` : ''}</span></footer>
      </article>

      <div className={`${styles.half} noPrint`}>
        <Card title="Status and payments">
          <div className={styles.stack}>
            <span><InvoiceStatusBadge status={inv.status} label={inv.statusLabel} /></span>
            {inv.payments.length ? (
              <ul className={styles.inlineList}>
                {inv.payments.map((p) => <li key={p.id}><Link className={styles.link} to={`/fees/receipts/${p.id}`}>{p.receiptNumber}</Link> · {p.paidAt} · {money(p.amountCents, inv.currency)}{p.voided ? ' · reversed' : ''}</li>)}
              </ul>
            ) : <p className={styles.muted}>No payments yet.</p>}
            {inv.adjustments.length > 0 && (
              <div className={styles.tight}>
                <strong>Adjustments</strong>
                {inv.adjustments.map((ad) => <span key={ad.id} className={styles.actions}><AdjustmentStatusBadge status={ad.status} label={ad.statusLabel} /> {ad.kindLabel} {money(ad.amountCents, ad.currency)} <span className={styles.small}>{ad.reason}</span></span>)}
              </div>
            )}
          </div>
        </Card>
        {staff && (
          <Card title="History">
            {history.length ? (
              <ul className={styles.inlineList}>
                {history.map((h) => <li key={h.id}><span>{h.summary}</span> <span className={styles.small}>· {h.by ?? 'System'} · {new Date(h.at).toLocaleString()}</span></li>)}
              </ul>
            ) : <p className={styles.muted}>Nothing recorded yet.</p>}
          </Card>
        )}
      </div>

      <ReasonModal open={modal === 'cancel'} onClose={() => setModal(null)} title={`Cancel ${inv.invoiceNumber}?`} description="The invoice stays on record, marked cancelled, and no longer counts as owed. Invoices with payments can't be cancelled: reverse the payments first." confirmLabel="Cancel invoice"
        onConfirm={async (reason) => { await feeService.cancelInvoice(inv.id, reason); done('Invoice cancelled.'); }} />
      <ConfirmationModal open={modal === 'delete'} onClose={() => setModal(null)} title={`Delete draft ${inv.invoiceNumber}?`} confirmLabel="Delete"
        onConfirm={async () => { await feeService.deleteInvoice(inv.id); navigate('/fees/invoices'); }}>
        Drafts were never sent to families, so they can be deleted.
      </ConfirmationModal>
      {modal === 'adjust' && <AdjustmentModal invoice={inv} canApprove={a.canApprove} userRole={user?.role} onClose={() => setModal(null)} onDone={(ad) => done(ad.status === 'pending' ? 'Adjustment sent for approval. The balance changes once an administrator approves it.' : 'Adjustment applied.')} />}
    </FeesFrame>
  );
}

export function AdjustmentModal({ invoice, canApprove, onClose, onDone }) {
  const [form, setForm] = useState({ kind: 'discount', amount: '', reason: '', invoiceItemId: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const submit = async (e) => {
    e.preventDefault();
    const cents = inputToCents(form.amount);
    if (!cents || Number.isNaN(cents)) { setErrors({ amountCents: 'Enter an amount above zero' }); return; }
    setBusy(true);
    setError(null);
    try {
      onDone(await feeService.createAdjustment({ invoiceId: invoice.id, invoiceItemId: form.invoiceItemId || null, kind: form.kind, amountCents: cents, reason: form.reason }));
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Adjust ${invoice.invoiceNumber}`} description={canApprove ? 'Applied at once and recorded with your name.' : 'Sent to an administrator for approval; the balance changes once approved.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="adjust" loading={busy}>{canApprove ? 'Apply' : 'Request approval'}</Button></>}>
      <form id="adjust" className={styles.stack} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <p className={styles.muted}>Balance now: <strong>{money(invoice.balanceCents, invoice.currency)}</strong>. The invoice keeps its original lines; the adjustment is shown separately.</p>
        <div className={styles.row}>
          <Select label="Kind" value={form.kind} options={ADJUSTMENT_KINDS.map((k) => ({ value: k, label: ADJUSTMENT_KIND_LABELS[k] }))} onChange={(e) => set({ kind: e.target.value })} />
          <AmountInput label="Amount" required currency={invoice.currency} value={form.amount} onChange={(v) => set({ amount: v })} error={errors.amountCents} />
        </div>
        {invoice.items?.length > 1 && <Select label="For one fee (optional)" value={form.invoiceItemId} placeholder="The whole invoice" options={invoice.items.map((l) => ({ value: l.id, label: `${l.description} (${money(l.amountCents, invoice.currency)})` }))} onChange={(e) => set({ invoiceItemId: e.target.value })} error={errors.invoiceItemId} />}
        <Input as="textarea" rows={2} label="Reason" required maxLength={255} value={form.reason} onChange={(e) => set({ reason: e.target.value })} error={errors.reason} />
      </form>
    </Modal>
  );
}
