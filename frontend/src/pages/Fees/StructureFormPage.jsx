import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { AmountInput } from './components/FeeBits.jsx';
import { centsToInput, inputToCents, money, termOptions, useFeeOptions, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

const blank = { name: '', yearId: '', termId: '', target: 'level', levelId: '', classId: '', currency: '', dueDate: '', effectiveFrom: '', effectiveTo: '', notes: '', isActive: true, items: [] };

/** /fees/structures/new and /fees/structures/:id. */
export default function StructureFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useAsync(() => (id ? feeService.structure(id) : Promise.resolve(null)), id ?? 'new');
  const s = existing.data;
  const [form, setForm] = useState(null);
  const opts = useFeeOptions(form?.yearId || s?.academicYear.id || '');
  const o = opts.data;
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (form || !o || (id && !s)) return;
    if (s) {
      setForm({
        name: s.name, yearId: s.academicYear.id, termId: s.term.id, target: s.class ? 'class' : s.level ? 'level' : 'school',
        levelId: s.level ? String(s.level.id) : '', classId: s.class?.id ?? '', currency: s.currency, dueDate: s.dueDate ?? '',
        effectiveFrom: s.effectiveFrom ?? '', effectiveTo: s.effectiveTo ?? '', notes: s.notes ?? '', isActive: s.isActive,
        items: s.items.map((i) => ({ feeItemId: i.feeItemId, amount: centsToInput(i.amountCents), isOptional: i.isOptional })),
      });
    } else {
      const y = o.years.find((x) => x.id === o.yearId);
      setForm({ ...blank, yearId: o.yearId ?? '', termId: y?.terms.find((t) => t.isCurrent)?.id ?? '', currency: o.currencies[0] ?? 'USD' });
    }
  }, [o, s, id, form]);

  if ((existing.loading && !s) || !form || !o) return <FeesFrame title={id ? 'Fee structure' : 'New fee structure'}>{existing.error || opts.error ? <Notification type="error">{(existing.error ?? opts.error).message}</Notification> : <LoadingSpinner block label="Loading…" />}</FeesFrame>;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const locked = Boolean(s?.locked);
  const canEdit = o.access.canConfigure && !s?.academicYear.archived;
  const year = o.years.find((y) => y.id === form.yearId);
  const usable = o.feeItems.filter((fi) => fi.currency === form.currency && (fi.isActive || form.items.some((it) => it.feeItemId === fi.id)));
  const setItem = (i, patch) => set('items', form.items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const addItem = () => {
    const next = usable.find((fi) => fi.isActive && !form.items.some((it) => it.feeItemId === fi.id));
    if (next) set('items', [...form.items, { feeItemId: next.id, amount: centsToInput(next.defaultAmountCents), isOptional: false }]);
  };
  const cents = form.items.map((it) => inputToCents(it.amount));
  const compulsory = form.items.reduce((sum, it, i) => sum + (!it.isOptional && Number.isInteger(cents[i]) ? cents[i] : 0), 0);
  const optional = form.items.reduce((sum, it, i) => sum + (it.isOptional && Number.isInteger(cents[i]) ? cents[i] : 0), 0);

  const submit = async (e) => {
    e.preventDefault();
    const bad = cents.findIndex((c) => c == null || Number.isNaN(c));
    if (bad >= 0) { setErrors({ [`items.${bad}.amountCents`]: 'Enter an amount like 150 or 150.50' }); return; }
    setSaving(true);
    setErrors({});
    setError(null);
    const body = {
      name: form.name, termId: form.termId, currency: form.currency,
      levelId: form.target === 'level' && form.levelId ? Number(form.levelId) : null,
      classId: form.target === 'class' && form.classId ? form.classId : null,
      dueDate: form.dueDate || null, effectiveFrom: form.effectiveFrom || null, effectiveTo: form.effectiveTo || null,
      notes: form.notes, isActive: form.isActive,
      items: form.items.map((it, i) => ({ feeItemId: it.feeItemId, amountCents: cents[i], isOptional: it.isOptional })),
    };
    try {
      const saved = s ? await feeService.updateStructure(s.id, body) : await feeService.createStructure(body);
      navigate('/fees/structures', { replace: false, state: { saved: saved.name } });
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <FeesFrame title={s ? s.name : 'New fee structure'} description={s ? `${s.term.name}, ${s.academicYear.name} · ${s.appliesTo}` : 'Choose the term and who pays, then the fees and their amounts.'}
      actions={s && <Button variant="secondary" to={`/fees/invoices/generate?structure=${s.id}`}>Generate invoices</Button>}>
      {locked && <Notification type="info" title={<><Lock size={14} aria-hidden="true" /> Invoiced</>}>{s.invoices} invoice{s.invoices === 1 ? ' was' : 's were'} made from this structure, so its fees, amounts, currency, term and target are locked. You can still rename it, change the dates and notes, or copy it to make a new one.</Notification>}
      {!canEdit && <Notification type="info">{s?.academicYear.archived ? 'This academic year is archived: read-only.' : 'Only administrators can change fee structures in your school.'}</Notification>}
      {error && <Notification type="error">{error}</Notification>}
      <form className={styles.grid2} onSubmit={submit} noValidate>
        <Card title="Fees">
          <div className={styles.stack}>
            {form.items.length > 0 && (
              <div className={styles.lineRow} aria-hidden="true"><span className={styles.lineHead}>Fee item</span><span className={styles.lineHead}>Amount</span><span className={styles.lineHead}>Optional</span><span /></div>
            )}
            {form.items.map((it, i) => (
              <div key={i} className={styles.lineRow}>
                <Select label="Fee item" hideLabel value={it.feeItemId} disabled={locked || !canEdit} options={usable.map((fi) => ({ value: fi.id, label: fi.isActive ? fi.name : `${fi.name} (inactive)` }))} onChange={(e) => { const fi = o.feeItems.find((x) => x.id === e.target.value); setItem(i, { feeItemId: e.target.value, amount: it.amount || centsToInput(fi?.defaultAmountCents) }); }} error={errors[`items.${i}.feeItemId`]} />
                <AmountInput label={`Amount for line ${i + 1}`} currency={form.currency} value={it.amount} disabled={locked || !canEdit} onChange={(v) => setItem(i, { amount: v })} error={errors[`items.${i}.amountCents`]} />
                <Checkbox label="Optional" checked={it.isOptional} disabled={locked || !canEdit} onChange={(e) => setItem(i, { isOptional: e.target.checked })} />
                <Button variant="ghost" icon={Trash2} aria-label={`Remove line ${i + 1}`} disabled={locked || !canEdit} onClick={() => set('items', form.items.filter((_, j) => j !== i))} />
              </div>
            ))}
            {errors.items && <p className={styles.danger}>{errors.items}</p>}
            {!usable.length && <p className={styles.muted}>No active fee items in {form.currency}. Add them under Fee items first.</p>}
            {!locked && canEdit && <span><Button variant="secondary" icon={Plus} onClick={addItem} disabled={!usable.some((fi) => fi.isActive && !form.items.some((it) => it.feeItemId === fi.id))}>Add fee</Button></span>}
            <div className={styles.total}><span>Compulsory total{optional > 0 && <span className={styles.small}> · optional charges {money(optional, form.currency)}</span>}</span><strong>{money(compulsory, form.currency)}</strong></div>
            <p className={styles.small}>Optional charges (e.g. transport) are added only for the students you choose when invoicing.</p>
          </div>
        </Card>
        <Card title="Details">
          <div className={styles.stack}>
            <Input label="Name" required maxLength={100} value={form.name} disabled={!canEdit} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder="e.g. Form 1 Term 1 fees" />
            <div className={styles.row}>
              <Select label="Academic year" value={form.yearId} disabled={locked || !canEdit} options={yearOptions(o.years.filter((y) => !y.archivedAt || y.id === form.yearId))} onChange={(e) => setForm((f) => ({ ...f, yearId: e.target.value, termId: '', classId: '' }))} />
              <Select label="Term" required value={form.termId} disabled={locked || !canEdit} placeholder="Choose a term" options={termOptions(year)} onChange={(e) => set('termId', e.target.value)} error={errors.termId} />
            </div>
            <Select label="Applies to" value={form.target} disabled={locked || !canEdit} options={[{ value: 'level', label: 'A grade (all its classes)' }, { value: 'class', label: 'One class' }, { value: 'school', label: 'Whole school' }]} onChange={(e) => set('target', e.target.value)} />
            {form.target === 'level' && <Select label="Grade" required value={form.levelId} disabled={locked || !canEdit} placeholder="Choose a grade" options={o.levels.map((l) => ({ value: String(l.id), label: l.name }))} onChange={(e) => set('levelId', e.target.value)} error={errors.levelId} />}
            {form.target === 'class' && <Select label="Class" required value={form.classId} disabled={locked || !canEdit} placeholder="Choose a class" options={o.classes.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => set('classId', e.target.value)} error={errors.classId} />}
            <Select label="Currency" value={form.currency} disabled={locked || !canEdit} options={o.currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value, items: [] }))} error={errors.currency} hint="One currency per structure. Use another structure for fees in another currency." />
            <Input label="Due date" type="date" value={form.dueDate} disabled={!canEdit} onChange={(e) => set('dueDate', e.target.value)} error={errors.dueDate} hint="Invoices made from it are due on this date unless you choose another." />
            <div className={styles.row}>
              <Input label="Effective from" type="date" value={form.effectiveFrom} disabled={!canEdit} onChange={(e) => set('effectiveFrom', e.target.value)} error={errors.effectiveFrom} />
              <Input label="Effective to" type="date" value={form.effectiveTo} disabled={!canEdit} onChange={(e) => set('effectiveTo', e.target.value)} error={errors.effectiveTo} />
            </div>
            <Input as="textarea" rows={3} label="Notes (optional)" maxLength={500} value={form.notes} disabled={!canEdit} onChange={(e) => set('notes', e.target.value)} />
            <Switch label="Active" hint="Inactive structures can't be used to make new invoices." checked={form.isActive} disabled={!canEdit} onChange={(v) => set('isActive', v)} />
            {canEdit && <div className={`${styles.actions} ${styles.end}`}><Button variant="ghost" to="/fees/structures">Cancel</Button><Button variant="primary" type="submit" loading={saving}>{s ? 'Save changes' : 'Create structure'}</Button></div>}
          </div>
        </Card>
      </form>
    </FeesFrame>
  );
}
