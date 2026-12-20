import { useMemo, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { minutesToTime, paperSchema, timeToMinutes, zodErrorPaths } from '@smc/shared';
import { examService } from '../../../services/examService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import ConflictWarning from './ConflictWarning.jsx';
import styles from './ExamForms.module.css';

const toForm = (p, exam) =>
  p
    ? {
        subjectId: p.subject.id,
        levelId: String(p.level.id),
        paperNumber: String(p.paperNumber),
        title: p.title ?? '',
        maxMark: String(p.maxMark),
        durationMinutes: p.durationMinutes ? String(p.durationMinutes) : '',
        classIds: p.classes.map((c) => c.id),
        instructions: p.instructions ?? '',
        date: p.date ?? '',
        startTime: p.startTime ?? '',
        endTime: p.endTime ?? '',
      }
    : { subjectId: '', levelId: exam.levels.length === 1 ? String(exam.levels[0].id) : '', paperNumber: '1', title: '', maxMark: '100', durationMinutes: '', classIds: exam.levels.length === 1 ? exam.classes.map((c) => c.id) : [], instructions: '', date: '', startTime: '', endTime: '' };

/**
 * Add / edit a paper (admins): subject, grade, classes, paper number, marks,
 * duration, optional date and time, and the confidential instructions.
 * Clashes are checked by the API before saving (and on request).
 */
export default function PaperForm({ open, onClose, exam, paper, options, onSaved }) {
  const [form, setForm] = useState(() => toForm(paper, exam));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [check, setCheck] = useState(null);
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setCheck(null);
  };

  const level = options.levels.find((l) => String(l.id) === form.levelId);
  const subjects = useMemo(() => options.subjects.filter((s) => !level || !s.phase || s.phase === level.phase), [options.subjects, level]);
  const levelClasses = exam.classes.filter((c) => String(c.levelId) === form.levelId);

  const setLevel = (v) => {
    const classes = exam.classes.filter((c) => String(c.levelId) === v).map((c) => c.id);
    setForm((f) => ({ ...f, levelId: v, classIds: classes }));
    setCheck(null);
  };
  /** Fill the end time from the start time and duration when it's empty or was filled before. */
  const setStart = (v) => {
    const mins = Number(form.durationMinutes);
    const start = timeToMinutes(v);
    setForm((f) => ({ ...f, startTime: v, endTime: start != null && mins ? minutesToTime(Math.min(start + mins, 23 * 60 + 59)) : f.endTime }));
    setCheck(null);
  };

  async function runCheck(data) {
    const res = await examService.check(exam.id, { paperId: paper?.id, durationMinutes: data.durationMinutes, date: data.date, startTime: data.startTime, endTime: data.endTime, classIds: data.classIds });
    setCheck(res);
    return res;
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const parsed = paperSchema.safeParse(form);
    if (!parsed.success) return setErrors(zodErrorPaths(parsed.error));
    setErrors({});
    setSaving(true);
    try {
      const saved = paper ? await examService.updatePaper(paper.id, parsed.data) : await examService.addPaper(exam.id, parsed.data);
      onSaved(saved);
    } catch (err) {
      if (err.code === 'EXAM_CONFLICT') setCheck(err.details);
      else {
        setErrors(fieldErrorsFrom(err));
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function onCheck() {
    const parsed = paperSchema.safeParse(form);
    if (!parsed.success) return setErrors(zodErrorPaths(parsed.error));
    if (!parsed.data.date) return setErrors({ date: 'Choose a date to check' });
    setErrors({});
    try {
      await runCheck(parsed.data);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      size="lg"
      title={paper ? `Edit ${paper.subject.name} Paper ${paper.paperNumber}` : 'Add a paper'}
      description={`${exam.name} · ${exam.startDate} to ${exam.endDate}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="secondary" icon={ShieldCheck} onClick={onCheck} disabled={saving || !form.date}>Check clashes</Button>
          <Button type="submit" form="paper-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">{paper ? 'Save paper' : 'Add paper'}</Button>
        </>
      }
    >
      <form id="paper-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        {paper?.hasMarks && <Notification type="info">Marks have been entered for this paper, so its subject, grade and maximum marks can't change.</Notification>}
        <div className={styles.grid}>
          <Select label="Grade" required placeholder="Choose a grade" value={form.levelId} error={errors.levelId} options={exam.levels.map((l) => ({ value: String(l.id), label: l.name }))} onChange={(e) => setLevel(e.target.value)} />
          <Select label="Subject" required placeholder="Choose a subject" value={form.subjectId} error={errors.subjectId} options={subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} onChange={(e) => set('subjectId', e.target.value)} />
          <Input label="Paper number" required type="number" min={1} max={9} value={form.paperNumber} error={errors.paperNumber} onChange={(e) => set('paperNumber', e.target.value)} />
          <Input label="Maximum marks" required type="number" min={1} max={1000} value={form.maxMark} error={errors.maxMark} onChange={(e) => set('maxMark', e.target.value)} />
          <Input label="Duration (minutes)" type="number" min={5} max={600} value={form.durationMinutes} error={errors.durationMinutes} onChange={(e) => set('durationMinutes', e.target.value)} />
          <Input label="Paper title" maxLength={150} value={form.title} error={errors.title} onChange={(e) => set('title', e.target.value)} hint="Confidential until the exam: admins and the subject's teachers only." />
        </div>

        <fieldset className={styles.fieldset}>
          <legend>Classes sitting this paper</legend>
          {errors.classIds && <p className={styles.error} role="alert">{errors.classIds}</p>}
          {levelClasses.length ? (
            <div className={styles.checks}>
              {levelClasses.map((c) => (
                <Checkbox key={c.id} label={c.name} checked={form.classIds.includes(c.id)} onChange={() => set('classIds', form.classIds.includes(c.id) ? form.classIds.filter((x) => x !== c.id) : [...form.classIds, c.id])} />
              ))}
            </div>
          ) : (
            <p className={styles.muted}>{form.levelId ? 'No class of this grade sits the exam.' : 'Choose the grade first.'}</p>
          )}
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend>Date and time (optional; can be set on the timetable later)</legend>
          <div className={styles.grid3}>
            <Input label="Date" type="date" min={exam.startDate} max={exam.endDate} value={form.date} error={errors.date} onChange={(e) => set('date', e.target.value)} />
            <Input label="Start time" type="time" value={form.startTime} error={errors.startTime} onChange={(e) => setStart(e.target.value)} />
            <Input label="End time" type="time" value={form.endTime} error={errors.endTime} onChange={(e) => set('endTime', e.target.value)} />
          </div>
        </fieldset>

        <Input as="textarea" rows={4} label="Instructions to candidates" maxLength={2000} value={form.instructions} error={errors.instructions} onChange={(e) => set('instructions', e.target.value)} hint="Confidential: admins and the subject's teachers only. Never shown to parents or students." />
        <ConflictWarning conflicts={check?.conflicts} warnings={check?.warnings} checked={Boolean(check)} />
      </form>
    </Modal>
  );
}
