import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { HandCoins } from 'lucide-react';
import { FEE_PAYMENT_METHODS, FEE_PAYMENT_METHOD_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { AmountInput, InvoiceStatusBadge, StudentPicker } from './components/FeeBits.jsx';
import { centsToInput, inputToCents, money } from './useFees.js';
import styles from './Fees.module.css';

const NEEDS_REFERENCE = new Set(['bank_transfer', 'mobile_money', 'pos', 'card']);
const today = () => new Date().toISOString().slice(0, 10);

/** /fees/payments/new: student → open invoices → amount, method, reference → receipt. */
export default function RecordPaymentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [student, setStudent] = useState(params.get('student') ? { id: params.get('student'), name: '…' } : null);
  const account = useAsync(() => (student ? feeService.studentAccount(student.id) : Promise.resolve(null)), student?.id ?? '');
  const acc = account.data;
  const [currency, setCurrency] = useState('');
  const [form, setForm] = useState({ amount: '', method: 'cash', reference: '', paidAt: today(), note: '' });
  const [mode, setMode] = useState('auto');
  const [split, setSplit] = useState({});
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  // Fill the student's name when opened from an invoice link; pick the first currency owed.
  useEffect(() => {
    if (!acc) return;
    if (student?.name === '…') setStudent({ id: acc.student.id, name: acc.student.name, admissionNumber: acc.student.admissionNumber, className: acc.student.class });
    const owed = acc.balances.map((b) => b.currency);
    const fromInvoice = acc.openInvoices.find((i) => i.id === params.get('invoice'));
    setCurrency((c) => (owed.includes(c) ? c : fromInvoice?.currency ?? owed[0] ?? ''));
    if (fromInvoice && !form.amount) {
      setMode('manual');
      setSplit({ [fromInvoice.id]: centsToInput(fromInvoice.balanceCents) });
      setForm((f) => ({ ...f, amount: centsToInput(fromInvoice.balanceCents) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acc]);

  const invoices = useMemo(() => (acc?.openInvoices ?? []).filter((i) => i.currency === currency), [acc, currency]);
  const owed = invoices.reduce((s, i) => s + i.balanceCents, 0);
  const cents = inputToCents(form.amount);
  const splitCents = invoices.map((i) => ({ id: i.id, cents: inputToCents(split[i.id] ?? '') }));
  const splitTotal = splitCents.reduce((s, x) => s + (Number.isInteger(x.cents) ? x.cents : 0), 0);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const pickStudent = (s) => { setStudent(s); setCurrency(''); setSplit({}); setMode('auto'); setErrors({}); setError(null); set({ amount: '' }); };

  const submit = async (e) => {
    e.preventDefault();
    if (!cents || Number.isNaN(cents)) { setErrors({ amountCents: 'Enter the amount received' }); return; }
    if (cents > owed) { setErrors({ amountCents: `More than the ${money(owed, currency)} owed in ${currency}. Overpayments aren't accepted.` }); return; }
    let allocations;
    if (mode === 'manual') {
      if (splitCents.some((x) => Number.isNaN(x.cents))) { setErrors({ allocations: 'Check the amounts for each invoice' }); return; }
      allocations = splitCents.filter((x) => x.cents > 0).map((x) => ({ invoiceId: x.id, amountCents: x.cents }));
      if (splitTotal !== cents) { setErrors({ allocations: `The amounts for each invoice add up to ${money(splitTotal, currency)}, not ${money(cents, currency)}` }); return; }
    }
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const r = await feeService.recordPayment({ studentId: student.id, currency, amountCents: cents, method: form.method, reference: form.reference, paidAt: form.paidAt, note: form.note, allocations });
      navigate(`/fees/receipts/${r.receipt.id}`, { state: { notice: `Payment recorded. Receipt ${r.receipt.receiptNumber}.` } });
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
      if (err.code === 'INVOICE_CHANGED' || err.code === 'OVERPAYMENT') account.reload();
    }
  };

  return (
    <FeesFrame title="Record payment" description="Record money received for a student's fees. A receipt with its own number is made at once; payments are never edited, only reversed by an administrator.">
      {error && <Notification type="error" onClose={() => setError(null)}>{error}</Notification>}
      <div className={styles.grid2}>
        <Card title="Student and invoices">
          <div className={styles.stack}>
            <StudentPicker value={student?.name === '…' ? null : student} onChange={pickStudent} autoFocus={!student} />
            {student && (account.loading && !acc ? <LoadingSpinner block label="Loading balance…" /> : account.error ? <Notification type="error">{account.error.message}</Notification> : acc && (
              !acc.openInvoices.length ? (
                <EmptyState compact icon={HandCoins} title="Nothing owed">{acc.student.name} has no unpaid issued invoices. Payments are recorded against invoices.</EmptyState>
              ) : (
                <>
                  {acc.balances.length > 1 && (
                    <SegmentedControl label="Currency paid in" options={acc.balances.map((b) => ({ value: b.currency, label: `${b.currency} · ${money(b.balanceCents, b.currency)}` }))} value={currency} onChange={(v) => { setCurrency(v); setSplit({}); }} />
                  )}
                  <p className={styles.muted}>Owed in {currency}: <strong>{money(owed, currency)}</strong>{acc.balances.length > 1 ? '. Other currencies are paid separately.' : ''}</p>
                  <SegmentedControl label="Apply the payment" size="sm" options={[{ value: 'auto', label: 'Oldest invoices first' }, { value: 'manual', label: 'Choose amounts' }]} value={mode} onChange={setMode} />
                  <table className={styles.allocTable}>
                    <thead><tr><th>Invoice</th><th>Due</th><th className={styles.right}>Balance</th>{mode === 'manual' && <th className={styles.right}>Pay</th>}</tr></thead>
                    <tbody>
                      {invoices.map((i) => (
                        <tr key={i.id}>
                          <td><span className={styles.cellMain}><span>{i.invoiceNumber}</span><span className={styles.small}>{i.term?.name} · <InvoiceStatusBadge status={i.status} label={i.statusLabel} /></span></span></td>
                          <td>{i.dueDate ?? '—'}</td>
                          <td className={`${styles.right} ${styles.num}`}>{money(i.balanceCents, i.currency)}</td>
                          {mode === 'manual' && <td className={styles.right}><div className={styles.allocInput}><AmountInput label={<span className="sr-only">Pay on {i.invoiceNumber}</span>} value={split[i.id] ?? ''} onChange={(v) => setSplit((s) => ({ ...s, [i.id]: v }))} /></div></td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {mode === 'manual' && <p className={errors.allocations ? styles.danger : styles.small}>{errors.allocations ?? `Split: ${money(splitTotal, currency)} of ${Number.isInteger(cents) ? money(cents, currency) : '—'}`}</p>}
                </>
              )
            ))}
          </div>
        </Card>
        <Card title="Payment">
          <form className={styles.stack} onSubmit={submit} noValidate>
            <AmountInput label="Amount received" required currency={currency || undefined} value={form.amount} onChange={(v) => set({ amount: v })} error={errors.amountCents} hint={owed ? `Up to ${money(owed, currency)}` : undefined} disabled={!invoices.length} />
            {owed > 0 && <span><Button size="sm" variant="ghost" onClick={() => set({ amount: centsToInput(owed) })}>Full balance</Button></span>}
            <Select label="Method" value={form.method} options={FEE_PAYMENT_METHODS.map((m) => ({ value: m, label: FEE_PAYMENT_METHOD_LABELS[m] }))} onChange={(e) => set({ method: e.target.value })} error={errors.method} />
            <Input label={`Transaction reference${NEEDS_REFERENCE.has(form.method) ? '' : ' (optional)'}`} required={NEEDS_REFERENCE.has(form.method)} maxLength={100} value={form.reference} onChange={(e) => set({ reference: e.target.value })} error={errors.reference} hint="Bank, mobile money or POS reference. A reference can be used only once." />
            <Input label="Date paid" type="date" required max={today()} value={form.paidAt} onChange={(e) => set({ paidAt: e.target.value })} error={errors.paidAt} />
            <Input as="textarea" rows={2} label="Note (optional)" maxLength={500} value={form.note} onChange={(e) => set({ note: e.target.value })} />
            <Button variant="primary" type="submit" icon={HandCoins} loading={saving} disabled={!invoices.length}>Record payment</Button>
          </form>
        </Card>
      </div>
    </FeesFrame>
  );
}
