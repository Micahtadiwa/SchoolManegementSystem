import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Eye, X } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { StudentPicker } from './components/FeeBits.jsx';
import { money, useFeeOptions, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

const SCOPES = [
  { value: 'structure', label: 'Everyone it applies to' },
  { value: 'class', label: 'One class' },
  { value: 'level', label: 'One grade' },
  { value: 'students', label: 'Chosen students' },
];
const ACTION = { create: ['success', 'New invoice'], additional: ['accent', 'Additional invoice'], skip: ['neutral', 'Skipped'] };

/** /fees/invoices/generate: structure → who → preview → create (drafts or issued). Nothing is saved before the preview is confirmed. */
export default function GenerateInvoicesPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [yearId, setYearId] = useState('');
  const opts = useFeeOptions(yearId);
  const o = opts.data;
  const [form, setForm] = useState({ structureId: params.get('structure') ?? '', scope: 'structure', classId: '', levelId: '', students: [], optional: [], issueDate: '', dueDate: '', note: '', issue: true, allowAdditional: false, notify: true });
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setPreview(null); };
  const structure = o?.structures.find((s) => s.id === form.structureId);
  const sd = useAsync(() => (form.structureId ? feeService.structure(form.structureId) : Promise.resolve(null)), form.structureId);
  const structureDetail = sd.data?.id === form.structureId ? sd.data : null;
  const optionalLines = structureDetail?.items.filter((i) => i.isOptional) ?? [];

  const body = useMemo(() => ({
    structureId: form.structureId, scope: form.scope,
    classId: form.scope === 'class' ? form.classId || null : null,
    levelId: form.scope === 'level' && form.levelId ? Number(form.levelId) : null,
    studentIds: form.scope === 'students' ? form.students.map((s) => s.id) : [],
    optionalFeeItemIds: form.optional, issueDate: form.issueDate || null, dueDate: form.dueDate || null, note: form.note,
    issue: form.issue, allowAdditional: form.allowAdditional,
  }), [form]);

  const run = async (dryRun) => {
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const r = await feeService.generateInvoices({ ...body, dryRun });
      if (dryRun) setPreview(r.preview);
      else navigate(`/fees/invoices?year=${yearId || o.yearId}`, { state: { notice: `${r.created} invoice${r.created === 1 ? '' : 's'} ${r.issued ? 'issued' : 'saved as drafts'}.` } });
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!o) return <FeesFrame title="Generate invoices">{opts.error ? <Notification type="error">{opts.error.message}</Notification> : <LoadingSpinner block label="Loading…" />}</FeesFrame>;
  const terms = Object.fromEntries(o.years.flatMap((y) => y.terms.map((t) => [t.id, t.name])));
  const usableStructures = o.structures.filter((s) => s.isActive);
  const target = structureDetail ? (structureDetail.class ? 'class' : structureDetail.level ? 'level' : 'school') : null;

  return (
    <FeesFrame title="Generate invoices" description="Invoices are made only for students enrolled in the structure's year and class or grade. A student is never invoiced twice from the same structure unless you ask for an additional invoice.">
      {error && <Notification type="error" onClose={() => setError(null)}>{error}</Notification>}
      <div className={styles.grid2}>
        <Card title="1. What and who">
          <div className={styles.stack}>
            <div className={styles.row}>
              <Select label="Academic year" value={yearId || o.yearId || ''} options={yearOptions(o.years.filter((y) => !y.archivedAt))} onChange={(e) => { setYearId(e.target.value); set({ structureId: '', optional: [] }); }} />
              <Select label="Fee structure" required value={form.structureId} placeholder={usableStructures.length ? 'Choose a structure' : 'No active structures'} options={usableStructures.map((s) => ({ value: s.id, label: `${s.name} (${terms[s.termId] ?? ''})` }))} onChange={(e) => set({ structureId: e.target.value, optional: [] })} error={errors.structureId} />
            </div>
            {structureDetail && (
              <p className={styles.muted}>{structureDetail.appliesTo} · {structureDetail.term.name} · compulsory {money(structureDetail.totalCents, structureDetail.currency)}{structureDetail.dueDate ? ` · due ${structureDetail.dueDate}` : ''}</p>
            )}
            <SegmentedControl label="Invoice" options={SCOPES.filter((s) => !(target === 'class' && (s.value === 'class' || s.value === 'level')) && !(target === 'level' && s.value === 'level'))} value={form.scope} onChange={(v) => set({ scope: v })} />
            {form.scope === 'class' && <Select label="Class" required value={form.classId} placeholder="Choose a class" options={o.classes.filter((c) => !c.archived && (!structureDetail?.level || c.levelId === structureDetail.level.id)).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => set({ classId: e.target.value })} error={errors.classId} />}
            {form.scope === 'level' && <Select label="Grade" required value={form.levelId} placeholder="Choose a grade" options={o.levels.map((l) => ({ value: String(l.id), label: l.name }))} onChange={(e) => set({ levelId: e.target.value })} error={errors.levelId} />}
            {form.scope === 'students' && (
              <div className={styles.tight}>
                <StudentPicker label="Add a student" value={null} onChange={(s) => s && !form.students.some((x) => x.id === s.id) && set({ students: [...form.students, s] })} />
                {form.students.length > 0 && (
                  <div className={styles.childTabs}>
                    {form.students.map((s) => <Badge key={s.id} tone="primary">{s.name} <button type="button" className={styles.chipRemove} aria-label={`Remove ${s.name}`} onClick={() => set({ students: form.students.filter((x) => x.id !== s.id) })}><X size={12} aria-hidden="true" /></button></Badge>)}
                  </div>
                )}
                {errors.studentIds && <p className={styles.danger}>{errors.studentIds}</p>}
              </div>
            )}
            {optionalLines.length > 0 && (
              <fieldset className={`${styles.tight} ${styles.fieldset}`}>
                <legend className={styles.strong}>Optional charges to include</legend>
                {optionalLines.map((l) => <Checkbox key={l.feeItemId} label={`${l.name} (${money(l.amountCents, structureDetail.currency)})`} checked={form.optional.includes(l.feeItemId)} onChange={(e) => set({ optional: e.target.checked ? [...form.optional, l.feeItemId] : form.optional.filter((x) => x !== l.feeItemId) })} />)}
                <span className={styles.small}>For optional charges only some students take, invoice those students separately with "Chosen students".</span>
              </fieldset>
            )}
          </div>
        </Card>
        <Card title="2. Dates and issuing">
          <div className={styles.stack}>
            <div className={styles.row}>
              <Input label="Issue date" type="date" value={form.issueDate} onChange={(e) => set({ issueDate: e.target.value })} hint="Default: today" error={errors.issueDate} />
              <Input label="Due date" type="date" value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} hint={structure?.dueDate ? `Default: ${structure.dueDate}` : 'Default: from fee settings'} error={errors.dueDate} />
            </div>
            <Input as="textarea" rows={2} label="Note on the invoices (optional)" maxLength={500} value={form.note} onChange={(e) => set({ note: e.target.value })} />
            <Switch label="Issue now" hint="Off = save as drafts to check and issue later. Families only see issued invoices." checked={form.issue} onChange={(v) => set({ issue: v })} />
            <Switch label="Additional invoice for students already invoiced" hint="Only when you really mean to bill them again from this structure." checked={form.allowAdditional} onChange={(v) => set({ allowAdditional: v })} />
            <Button variant="primary" icon={Eye} loading={busy && !preview} disabled={!form.structureId} onClick={() => run(true)}>Preview</Button>
          </div>
        </Card>
      </div>
      {preview && (
        <Card title="3. Preview" subtitle={`${preview.structure.name} · ${preview.structure.term}, ${preview.structure.academicYear} · issue ${preview.issueDate}${preview.dueDate ? ` · due ${preview.dueDate}` : ''}`} padded={false}
          actions={<Button variant="primary" loading={busy} disabled={!preview.counts.create && !preview.counts.additional} onClick={() => run(false)}>{form.issue ? 'Create and issue' : 'Save as drafts'} {preview.counts.create + preview.counts.additional}</Button>}>
          <div className={`${styles.stack} ${styles.pad}`}>
            <div className={styles.money}>
              <div className={styles.moneyCard}><span>Per student</span><strong>{money(preview.totalCents, preview.currency)}</strong><small>{preview.lines.map((l) => l.description).join(', ')}</small></div>
              <div className={styles.moneyCard}><span>New invoices</span><strong>{preview.counts.create}</strong>{preview.counts.additional > 0 && <small>+ {preview.counts.additional} additional</small>}</div>
              <div className={styles.moneyCard}><span>Skipped</span><strong>{preview.counts.skip}</strong><small>Already invoiced or not eligible</small></div>
              <div className={styles.moneyCard}><span>Total to invoice</span><strong>{money(preview.grandTotalCents, preview.currency)}</strong></div>
            </div>
            {!preview.students.length && <Notification type="info">No students are enrolled in {preview.structure.appliesTo} this year.</Notification>}
          </div>
          <DataTable
            columns={[
              { key: 'student', header: 'Student', primary: true, render: (r) => <span className={styles.cellMain}><span>{r.student.name}</span><span className={styles.small}>{r.student.admissionNumber}</span></span> },
              { key: 'class', header: 'Class', render: (r) => r.className ?? '—' },
              { key: 'action', header: 'Result', render: (r) => <Badge tone={ACTION[r.action][0]} dot>{ACTION[r.action][1]}</Badge> },
              { key: 'why', header: '', render: (r) => <span className={styles.small}>{r.reason ?? ''}</span> },
            ]}
            rows={preview.students.map((r) => ({ ...r, id: r.student.id }))}
          />
        </Card>
      )}
    </FeesFrame>
  );
}
