import { useEffect, useId, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { DEFAULT_CLASS_CAPACITY, SCHOOL_PHASE_LABELS, classSchema, classUpdateSchema, formatClassName, zodErrorPaths } from '@smc/shared';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import { yearLabel } from '../useAcademicOptions.js';
import styles from './Forms.module.css';

const toForm = (c, yearId) =>
  c
    ? { academicYearId: c.academicYear.id, levelId: String(c.level.id), stream: c.stream ?? '', name: c.name, capacity: String(c.capacity ?? ''), room: c.room ?? '', classTeacherId: c.classTeacher?.id ?? '' }
    : { academicYearId: yearId ?? '', levelId: '', stream: '', name: '', capacity: String(DEFAULT_CLASS_CAPACITY), room: '', classTeacherId: '' };

/** Create a class (grade + stream in a year) or edit one. The year of an existing class never changes. */
export default function ClassForm({ open, cls, yearId, options, onClose, onSave }) {
  const [form, setForm] = useState(() => toForm(cls, yearId));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    setForm(toForm(cls, yearId));
    setNameTouched(Boolean(cls && cls.name !== formatClassName(cls.level.name, cls.stream)));
    setErrors({});
    setError(null);
  }, [open, cls, yearId]);

  const levels = (options?.levels ?? []).filter((l) => l.isActive || String(l.id) === form.levelId);
  const level = levels.find((l) => String(l.id) === form.levelId);
  const autoName = level ? formatClassName(level.name, form.stream.trim().length <= 2 ? form.stream.trim().toUpperCase() : form.stream.trim()) : '';
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  async function submit(e) {
    e.preventDefault();
    const body = { ...form, name: nameTouched ? form.name : '' };
    const check = (cls ? classUpdateSchema : classSchema).safeParse(body);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setError(null);
    try {
      await onSave(check.data);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const openYears = (options?.years ?? []).filter((y) => !y.archivedAt);
  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      size="lg"
      title={cls ? `Edit ${cls.name}` : 'New class'}
      description={cls ? `${cls.academicYear.name}. The grade can only change while the class has no students.` : 'A class is one grade and stream in an academic year, e.g. Form 1A.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form="class-form" icon={cls ? Save : Plus} loading={saving} loadingText="Saving…">{cls ? 'Save changes' : 'Create class'}</Button>
        </>
      }
    >
      <form id="class-form" className={styles.form} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.row3}>
          {!cls && (
            <Select label="Academic year" required value={form.academicYearId} onChange={(e) => set('academicYearId', e.target.value)} error={errors.academicYearId} placeholder="Choose…" options={openYears.map((y) => ({ value: y.id, label: yearLabel(y) }))} />
          )}
          <Select
            label="Grade / form"
            required
            value={form.levelId}
            onChange={(e) => set('levelId', e.target.value)}
            error={errors.levelId}
            placeholder="Choose…"
            options={levels.map((l) => ({ value: String(l.id), label: l.name, group: SCHOOL_PHASE_LABELS[l.phase] }))}
          />
          <Input label="Stream" value={form.stream} onChange={(e) => set('stream', e.target.value)} error={errors.stream} list={listId} hint="A, B, Blue, Gold… (optional)" />
          <datalist id={listId}>{(options?.streams ?? []).map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div className={styles.row2}>
          <Input
            label="Class name"
            value={nameTouched ? form.name : autoName}
            placeholder={autoName || 'Built from the grade and stream'}
            onChange={(e) => { setNameTouched(true); set('name', e.target.value); }}
            error={errors.name}
            hint={nameTouched ? 'Clear it to use the automatic name.' : 'Automatic; type to choose your own.'}
            onBlur={() => !form.name.trim() && setNameTouched(false)}
          />
          <Input label="Room" value={form.room} onChange={(e) => set('room', e.target.value)} error={errors.room} />
        </div>
        <div className={styles.row2}>
          <Input label="Capacity" type="number" min={1} max={500} required value={form.capacity} onChange={(e) => set('capacity', e.target.value)} error={errors.capacity} hint={cls ? `Can't be lower than the ${cls.enrolled} students already in the class.` : 'Maximum number of students.'} />
          <Select
            label="Class teacher"
            value={form.classTeacherId}
            onChange={(e) => set('classTeacherId', e.target.value)}
            error={errors.classTeacherId}
            placeholder="Not assigned yet"
            options={(options?.teachers ?? []).map((t) => ({ value: t.id, label: `${t.name} · ${t.staffNumber}${t.status !== 'active' ? ` (${t.status.replace('_', ' ')})` : ''}` }))}
          />
        </div>
      </form>
    </Modal>
  );
}
