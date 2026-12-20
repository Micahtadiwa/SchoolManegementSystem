import { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { EXAM_TYPES, EXAM_TYPE_LABELS, examSchema, zodErrorPaths } from '@smc/shared';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './ExaminationForm.module.css';

const blank = (o) => ({ name: '', type: 'end_of_term', termId: o?.years.find((y) => y.id === o.yearId)?.terms.find((t) => t.isCurrent)?.id ?? '', description: '', startDate: '', endDate: '', classIds: [] });

/**
 * Create / edit an examination: name, type, term (which sets the year),
 * dates and the classes that sit it (picked by grade).
 * options: /exams/options for the chosen year; onYear(id) reloads them.
 */
export default function ExaminationForm({ exam, options, yearId, onYear, onSubmit, onCancel }) {
  const [form, setForm] = useState(() =>
    exam
      ? { name: exam.name, type: exam.type, termId: exam.term.id, description: exam.description ?? '', startDate: exam.startDate, endDate: exam.endDate, classIds: exam.classes.map((c) => c.id) }
      : blank(options),
  );
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const year = options.years.find((y) => y.id === yearId);
  const term = year?.terms.find((t) => t.id === form.termId);
  const byLevel = useMemo(() => {
    const m = new Map();
    for (const c of options.classes) {
      if (!m.has(c.levelId)) m.set(c.levelId, { id: c.levelId, name: c.levelName, classes: [] });
      m.get(c.levelId).classes.push(c);
    }
    return [...m.values()];
  }, [options.classes]);

  const toggle = (id) => set('classIds', form.classIds.includes(id) ? form.classIds.filter((x) => x !== id) : [...form.classIds, id]);
  const toggleLevel = (lvl) => {
    const ids = lvl.classes.map((c) => c.id);
    const all = ids.every((id) => form.classIds.includes(id));
    set('classIds', all ? form.classIds.filter((x) => !ids.includes(x)) : [...new Set([...form.classIds, ...ids])]);
  };

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const check = examSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setErrors({});
    setSaving(true);
    try {
      await onSubmit(check.data);
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      {error && <Notification type="error" title="The examination was not saved">{error}</Notification>}
      <Card title="Examination details">
        <div className={styles.grid}>
          <Input label="Name" required maxLength={100} placeholder="e.g. Term 1 End-of-Term Examinations" value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} className={styles.wide} />
          <Select label="Type" required value={form.type} error={errors.type} options={EXAM_TYPES.map((t) => ({ value: t, label: EXAM_TYPE_LABELS[t] }))} onChange={(e) => set('type', e.target.value)} />
          <Select
            label="Academic year"
            required
            value={yearId ?? ''}
            options={options.years.filter((y) => !y.archivedAt || y.id === yearId).map((y) => ({ value: y.id, label: `${y.name}${y.isCurrent ? ' (active)' : ''}` }))}
            onChange={(e) => {
              setForm((f) => ({ ...f, termId: '', classIds: [] }));
              onYear(e.target.value);
            }}
            disabled={Boolean(exam)}
            hint={exam ? "An exam stays in its year; its classes belong to that year." : undefined}
          />
          <Select label="Term" required placeholder="Choose a term" value={form.termId} error={errors.termId} options={(year?.terms ?? []).map((t) => ({ value: t.id, label: `${t.name}${t.startDate ? ` (${t.startDate} – ${t.endDate})` : ''}` }))} onChange={(e) => set('termId', e.target.value)} />
          <Input label="Start date" required type="date" value={form.startDate} min={term?.startDate ?? year?.startDate} max={term?.endDate ?? year?.endDate} error={errors.startDate} onChange={(e) => set('startDate', e.target.value)} />
          <Input label="End date" required type="date" value={form.endDate} min={form.startDate || term?.startDate || year?.startDate} max={term?.endDate ?? year?.endDate} error={errors.endDate} onChange={(e) => set('endDate', e.target.value)} />
          <Input as="textarea" rows={3} label="Description" maxLength={1000} value={form.description} error={errors.description} onChange={(e) => set('description', e.target.value)} className={styles.wide} hint="Shown to parents and students with the published timetable." />
        </div>
      </Card>

      <Card title="Classes sitting this examination" subtitle={`${form.classIds.length} selected`}>
        {errors.classIds && <p className={styles.error} role="alert">{errors.classIds}</p>}
        {byLevel.length === 0 ? (
          <p className={styles.muted}>This academic year has no classes yet. Add them under Classes &amp; Subjects.</p>
        ) : (
          <div className={styles.levels}>
            {byLevel.map((lvl) => {
              const ids = lvl.classes.map((c) => c.id);
              const all = ids.every((id) => form.classIds.includes(id));
              return (
                <fieldset key={lvl.id} className={styles.level}>
                  <legend className="sr-only">{lvl.name}</legend>
                  <Checkbox label={<strong>{lvl.name}</strong>} checked={all} onChange={() => toggleLevel(lvl)} />
                  <div className={styles.classes}>
                    {lvl.classes.map((c) => (
                      <Checkbox key={c.id} label={`${c.name} (${c.students})`} checked={form.classIds.includes(c.id)} onChange={() => toggle(c.id)} />
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}
      </Card>

      <div className={styles.footer}>
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" icon={Save} loading={saving} loadingText="Saving…">{exam ? 'Save changes' : 'Create examination'}</Button>
      </div>
    </form>
  );
}
