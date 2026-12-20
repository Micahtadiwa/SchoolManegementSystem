import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { AmountInput, StudentPicker } from './components/FeeBits.jsx';
import { centsToInput, inputToCents, money, termOptions, useFeeOptions, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/invoices/new (one student, any lines) and /fees/invoices/:id/edit (drafts only). */
export default function ManualInvoicePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useAsync(() => (id ? feeService.invoice(id) : Promise.resolve(null)), id ?? 'new');
  const inv = existing.data?.invoice;
  const [yearId, setYearId] = useState('');
  const opts = useFeeOptions(yearId);
  const o = opts.data;
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (form || !o || (id && !inv)) return;
    if (inv) setForm({ student: { id: inv.student.id, name: inv.student.name, admissionNumber: inv.student.admissionNumber, className: inv.class?.name }, termId: inv.term?.id ?? '', currency: inv.currency, issueDate: inv.issueDate ?? '', dueDate: inv.dueDate ?? '', note: inv.note ?? '', issue: false, lines: inv.items.map((l) => ({ feeItemId: l.feeItemId ?? '', description: l.description, amount: centsToInput(l.amountCents) })) });
    else setForm({ student: null, termId: o.years.find((y) => y.id === o.yearId)?.terms.find((t) => t.isCurrent)?.id ?? '', currency: o.currencies[0] ?? 'USD', issueDate: '', dueDate: '', note: '', issue: true, lines: [{ feeItemId: '', description: '', amount: '' }] });
  }, [o, inv, id, form]);

  if (!form || !o) return <FeesFrame title={id ? 'Edit draft invoice' : 'Single invoice'}>{existing.error || opts.error ? <Notification type="error">{(existing.error ?? opts.error).message}</Notification> : <LoadingSpinner block label="Loading…" />}</FeesFrame>;
  if (inv && inv.storedStatus !== 'draft') return <FeesFrame title={inv.invoiceNumber}><Notification type="info">Only drafts can be edited. Issued invoices are kept as they are; cancel and re-invoice if something is wrong.</Notification></FeesFrame>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (i, patch) => set({ lines: form.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const year = o.years.find((y) => y.id === (yearId || o.yearId));
  const cents = form.lines.map((l) => inputToCents(l.amount));
  const total = cents.reduce((s, c) => s + (Number.isInteger(c) ? c : 0), 0);
  const items = o.feeItems.filter((f) => f.isActive && f.currency === form.currency);

  const submit = async (e) => {
    e.preventDefault();
    const bad = cents.findIndex((c) => c == null || Number.isNaN(c));
    if (bad >= 0) { setErrors({ [`items.${bad}.amountCents`]: 'Enter an amount like 150 or 150.50' }); return; }
    if (!form.student) { setErrors({ studentId: 'Choose a student' }); return; }
    setSaving(true);
    setErrors({});
    setError(null);
    const lines = form.lines.map((l, i) => ({ feeItemId: l.feeItemId || null, description: l.description, amountCents: cents[i] }));
    try {
      if (inv) {
        await feeService.updateInvoice(inv.id, { issueDate: form.issueDate || null, dueDate: form.dueDate || null, note: form.note, items: lines });
        navigate(`/fees/invoices/${inv.id}`);
      } else {
        const r = await feeService.createInvoice({ studentId: form.student.id, termId: form.termId, currency: form.currency, issueDate: form.issueDate || null, dueDate: form.dueDate || null, note: form.note, issue: form.issue, items: lines });
        navigate(`/fees/invoices/${r.invoice.id}`);
      }
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <FeesFrame title={inv ? `Edit ${inv.invoiceNumber}` : 'Single invoice'} description={inv ? 'Drafts can change until they are issued.' : 'For one student: extra charges, a late admission or anything outside a fee structure.'}>
      {error && <Notification type="error">{error}</Notification>}
      <form className={styles.grid2} onSubmit={submit} noValidate>
        <Card title="Lines">
          <div className={styles.stack}>
            {form.lines.map((l, i) => (
              <div key={i} className={styles.lineRow}>
                <Input label={i === 0 ? 'Description' : `Line ${i + 1}`} required maxLength={150} value={l.description} list="fee-item-names" onChange={(e) => { const fi = items.find((x) => x.name === e.target.value); setLine(i, { description: e.target.value, feeItemId: fi?.id ?? '', amount: l.amount || centsToInput(fi?.defaultAmountCents) }); }} error={errors[`items.${i}.description`]} />
                <AmountInput label={i === 0 ? 'Amount' : `Amount, line ${i + 1}`} currency={form.currency} value={l.amount} onChange={(v) => setLine(i, { amount: v })} error={errors[`items.${i}.amountCents`]} />
                <span />
                <Button variant="ghost" icon={Trash2} aria-label={`Remove line ${i + 1}`} disabled={form.lines.length === 1} onClick={() => set({ lines: form.lines.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <datalist id="fee-item-names">{items.map((f) => <option key={f.id} value={f.name} />)}</datalist>
            {errors.items && <p className={styles.danger}>{errors.items}</p>}
            <span><Button variant="secondary" icon={Plus} onClick={() => set({ lines: [...form.lines, { feeItemId: '', description: '', amount: '' }] })}>Add line</Button></span>
            <div className={styles.total}><span>Total</span><strong>{money(total, form.currency)}</strong></div>
          </div>
        </Card>
        <Card title="Details">
          <div className={styles.stack}>
            {inv ? <p className={styles.muted}><strong>{inv.student.name}</strong> · {inv.term?.name} · {inv.currency}</p> : (
              <>
                <StudentPicker value={form.student} onChange={(s) => set({ student: s })} autoFocus />
                {errors.studentId && <p className={styles.danger}>{errors.studentId}</p>}
                <div className={styles.row}>
                  <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years.filter((y) => !y.archivedAt))} onChange={(e) => { setYearId(e.target.value); set({ termId: '' }); }} />
                  <Select label="Term" required value={form.termId} placeholder="Choose a term" options={termOptions(year)} onChange={(e) => set({ termId: e.target.value })} error={errors.termId} />
                </div>
                <Select label="Currency" value={form.currency} options={o.currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => set({ currency: e.target.value })} error={errors.currency} />
              </>
            )}
            <div className={styles.row}>
              <Input label="Issue date" type="date" value={form.issueDate} onChange={(e) => set({ issueDate: e.target.value })} hint="Default: today" error={errors.issueDate} />
              <Input label="Due date" type="date" value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} hint="Default: from fee settings" error={errors.dueDate} />
            </div>
            <Input as="textarea" rows={2} label="Note (optional)" maxLength={500} value={form.note} onChange={(e) => set({ note: e.target.value })} />
            {!inv && <Switch label="Issue now" hint="Off = save as a draft." checked={form.issue} onChange={(v) => set({ issue: v })} />}
            <div className={`${styles.actions} ${styles.end}`}><Button variant="ghost" to={inv ? `/fees/invoices/${inv.id}` : '/fees/invoices'}>Cancel</Button><Button variant="primary" type="submit" loading={saving}>{inv ? 'Save draft' : form.issue ? 'Create and issue' : 'Save draft'}</Button></div>
          </div>
        </Card>
      </form>
    </FeesFrame>
  );
}
