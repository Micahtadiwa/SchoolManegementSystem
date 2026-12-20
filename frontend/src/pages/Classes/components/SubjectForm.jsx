import { useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { SUBJECT_PHASE_LABELS, subjectSchema, zodErrorPaths } from '@smc/shared';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import Select from '../../../components/common/Select.jsx';
import Switch from '../../../components/common/Switch.jsx';
import styles from './Forms.module.css';

const EMPTY = { name: '', code: '', phase: 'both', isActive: true };

/**
 * Register or edit a subject, and choose the grades/forms that take it in the
 * selected year (compulsory or optional). `onSave(subject, levels)` saves both.
 */
export default function SubjectForm({ open, subject, year, levels, phases, onClose, onSave }) {
  const [form, setForm] = useState(EMPTY);
  const [chosen, setChosen] = useState({}); // levelId -> 'compulsory' | 'optional'
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const canOffer = year && !year.archivedAt;
  // "All sections" plus each section the school runs (and the subject's own, if it is another).
  const phaseOptions = ['both', ...(phases ?? ['ecd', 'primary', 'secondary'])]
    .concat(subject?.phase && !(phases ?? []).includes(subject.phase) ? [subject.phase] : [])
    .map((v) => ({ value: v, label: SUBJECT_PHASE_LABELS[v] }));

  useEffect(() => {
    if (!open) return;
    setForm(subject ? { name: subject.name, code: subject.code, phase: subject.phase ?? 'both', isActive: subject.isActive } : EMPTY);
    setChosen(Object.fromEntries((subject?.levels ?? []).map((l) => [l.levelId, l.isCompulsory ? 'compulsory' : 'optional'])));
    setErrors({});
    setError(null);
  }, [open, subject]);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const shown = (levels ?? []).filter((l) => l.isActive && (form.phase === 'both' || l.phase === form.phase));
  const toggle = (id, on) => setChosen((c) => { const n = { ...c }; if (on) n[id] = 'compulsory'; else delete n[id]; return n; });

  async function submit(e) {
    e.preventDefault();
    const check = subjectSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    const picked = shown.filter((l) => chosen[l.id]).map((l) => ({ levelId: l.id, isCompulsory: chosen[l.id] === 'compulsory' }));
    setSaving(true);
    setError(null);
    try {
      await onSave(check.data, canOffer ? picked : null);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length || fe.levels) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      size="lg"
      title={subject ? `Edit ${subject.name}` : 'Register a subject'}
      description="Names and codes are unique in your school."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form="subject-form" icon={subject ? Save : Plus} loading={saving} loadingText="Saving…">{subject ? 'Save changes' : 'Register subject'}</Button>
        </>
      }
    >
      <form id="subject-form" className={styles.form} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.row2}>
          <Input label="Subject name" required value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} />
          <Input label="Code" required value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} error={errors.code} hint="Letters, numbers and hyphens, e.g. MATH-P" />
        </div>
        <SegmentedControl label="Taught in" options={phaseOptions} value={form.phase} onChange={(v) => set('phase', v)} />
        <Switch label="Active" hint="Inactive subjects keep their history but can't be given to grades or teachers." checked={form.isActive} onChange={(v) => set('isActive', v)} />

        <div className={styles.sectionHead}>
          <h3 className={styles.subhead}>Grades taking it {year ? `in ${year.name}` : ''}</h3>
          {canOffer && shown.length > 0 && form.isActive && (
            <div className={styles.inlineActions}>
              <Button size="sm" variant="ghost" onClick={() => setChosen(Object.fromEntries(shown.map((l) => [l.id, chosen[l.id] ?? 'compulsory'])))}>All</Button>
              <Button size="sm" variant="ghost" onClick={() => setChosen({})}>None</Button>
            </div>
          )}
        </div>
        {!canOffer ? (
          <p className={styles.muted}>{year ? `${year.name} is archived: its subjects can't change.` : 'Create an academic year to assign subjects to grades.'}</p>
        ) : !form.isActive ? (
          <p className={styles.muted}>Make the subject active to give it to grades.</p>
        ) : (
          <ul className={styles.levelTable}>
            {shown.map((l) => (
              <li key={l.id} className={styles.pickRow}>
                <Checkbox label={l.name} checked={Boolean(chosen[l.id])} onChange={(e) => toggle(l.id, e.target.checked)} />
                {chosen[l.id] && (
                  <Select
                    label={`${l.name}: compulsory or optional`}
                    hideLabel
                    value={chosen[l.id]}
                    onChange={(e) => setChosen((c) => ({ ...c, [l.id]: e.target.value }))}
                    options={[{ value: 'compulsory', label: 'Compulsory' }, { value: 'optional', label: 'Optional' }]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </form>
    </Modal>
  );
}
