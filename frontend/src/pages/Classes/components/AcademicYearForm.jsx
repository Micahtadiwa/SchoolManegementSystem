import { useEffect, useState } from 'react';
import { CalendarPlus, Plus, Save, Trash2, Wand2 } from 'lucide-react';
import { academicYearSchema, zodErrorPaths } from '@smc/shared';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './Forms.module.css';

const firstYear = (name) => Number(String(name).slice(0, 4)) || new Date().getFullYear();

/** Three terms spread over a calendar year (a starting point the admin can change). */
function typicalTerms(startYear) {
  const d = (m, day) => `${startYear}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return [
    { number: 1, name: 'Term 1', startDate: d(1, 13), endDate: d(4, 10) },
    { number: 2, name: 'Term 2', startDate: d(5, 12), endDate: d(8, 7) },
    { number: 3, name: 'Term 3', startDate: d(9, 8), endDate: d(12, 4) },
  ];
}

function emptyYear(years) {
  const latest = years?.[0];
  const y = latest ? firstYear(latest.name) + 1 : new Date().getFullYear();
  return { name: String(y), startDate: `${y}-01-13`, endDate: `${y}-12-04`, terms: typicalTerms(y), currentTerm: '' };
}

/** Create or edit an academic year with up to three terms. Returns the saved year through onSaved. */
export default function AcademicYearForm({ open, year, years, onClose, onSave }) {
  const [form, setForm] = useState(() => emptyYear(years));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      year
        ? {
            name: year.name,
            startDate: year.startDate,
            endDate: year.endDate,
            terms: year.terms.map(({ number, name, startDate, endDate }) => ({ number, name, startDate, endDate })),
            currentTerm: String(year.terms.find((t) => t.isCurrent)?.number ?? ''),
          }
        : emptyYear(years),
    );
    setErrors({});
    setError(null);
  }, [open, year, years]);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const setTerm = (i, k, v) => {
    setForm((f) => ({ ...f, terms: f.terms.map((t, j) => (j === i ? { ...t, [k]: v } : t)) }));
    setErrors((e) => ({ ...e, [`terms.${i}.${k}`]: undefined }));
  };
  const addTerm = () => {
    const used = new Set(form.terms.map((t) => t.number));
    const number = [1, 2, 3].find((n) => !used.has(n));
    if (number) set('terms', [...form.terms, { number, name: `Term ${number}`, startDate: '', endDate: '' }].sort((a, b) => a.number - b.number));
  };

  async function submit(e) {
    e.preventDefault();
    const check = academicYearSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setError(null);
    try {
      await onSave(check.data);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length || err.code === 'YEAR_OVERLAP') setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      size="lg"
      title={year ? `Edit ${year.name}` : 'New academic year'}
      description="Dates must not overlap another open year. Terms must fall inside the year, in order."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form="year-form" icon={year ? Save : CalendarPlus} loading={saving} loadingText="Saving…">
            {year ? 'Save changes' : 'Create year'}
          </Button>
        </>
      }
    >
      <form id="year-form" className={styles.form} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.row3}>
          <Input label="Name" required value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} hint='e.g. "2027" or "2027/28"' />
          <Input label="Starts" type="date" required value={form.startDate} onChange={(e) => set('startDate', e.target.value)} error={errors.startDate} />
          <Input label="Ends" type="date" required value={form.endDate} onChange={(e) => set('endDate', e.target.value)} error={errors.endDate} />
        </div>

        <div className={styles.sectionHead}>
          <h3 className={styles.subhead}>Terms</h3>
          <div className={styles.inlineActions}>
            <Button size="sm" variant="ghost" icon={Wand2} onClick={() => set('terms', typicalTerms(firstYear(form.name)))}>Typical terms</Button>
            {form.terms.length < 3 && <Button size="sm" variant="secondary" icon={Plus} onClick={addTerm}>Add term</Button>}
          </div>
        </div>
        {errors.terms && <p className={styles.error}>{errors.terms}</p>}
        {form.terms.length === 0 && <p className={styles.muted}>No terms yet. You can add them later.</p>}
        {form.terms.map((t, i) => (
          <div key={t.number} className={styles.termRow}>
            <Input label={`Term ${t.number} name`} value={t.name} onChange={(e) => setTerm(i, 'name', e.target.value)} error={errors[`terms.${i}.name`]} />
            <Input label="Starts" type="date" value={t.startDate} onChange={(e) => setTerm(i, 'startDate', e.target.value)} error={errors[`terms.${i}.startDate`] ?? errors[`terms.${i}.number`]} />
            <Input label="Ends" type="date" value={t.endDate} onChange={(e) => setTerm(i, 'endDate', e.target.value)} error={errors[`terms.${i}.endDate`]} />
            <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Remove term ${t.number}`} className={styles.termRemove} onClick={() => set('terms', form.terms.filter((_, j) => j !== i))} />
          </div>
        ))}
        <Select
          label="Current term"
          value={form.currentTerm}
          onChange={(e) => set('currentTerm', e.target.value)}
          error={errors.currentTerm}
          placeholder="None"
          options={form.terms.map((t) => ({ value: String(t.number), label: t.name || `Term ${t.number}` }))}
          hint="Shown as the default term in Settings while this is the active year."
        />
      </form>
    </Modal>
  );
}
