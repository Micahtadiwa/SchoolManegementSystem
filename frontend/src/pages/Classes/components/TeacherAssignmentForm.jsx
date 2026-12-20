import { useEffect, useMemo, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { TEACHING_MODEL_SHORT, allocationSchema, effectiveTeachingModel, zodErrorPaths } from '@smc/shared';
import { academicService } from '../../../services/academicService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './Forms.module.css';

const MODEL_HINTS = {
  class_teacher: 'Class teacher model: the class teacher usually takes all or most subjects. Tick “Also class teacher” and choose every subject they teach.',
  subject_teacher: 'Subject teacher model: each subject has its own teacher; the class teacher looks after the class and needn’t teach any subject.',
  hybrid: 'Hybrid model: the class teacher may take some subjects while specialists take others.',
};

/**
 * Give one teacher one or more subjects in one or more classes of a year,
 * optionally with the class-teacher duty of one class. Pairs another teacher
 * already has need "Take over" (409 ASSIGNMENT_TAKEN) or, when the school
 * allows shared subjects, "Teach alongside" (co-teacher).
 * onDone(result) gets { added, skipped, replaced, shared, classTeacherSet, offeringsAdded, warnings }.
 */
export default function TeacherAssignmentForm({ open, yearId, options, teacherId: presetTeacher, classId: presetClass, subjectIds: presetSubjects, onClose, onDone }) {
  const [teacherId, setTeacherId] = useState('');
  const [classIds, setClassIds] = useState([]);
  const [subjectIds, setSubjectIds] = useState([]);
  const [classTeacher, setClassTeacher] = useState(false);
  const [classes, setClasses] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTeacherId(presetTeacher ?? '');
    setClassIds(presetClass ? [presetClass] : []);
    setSubjectIds(presetSubjects ?? []);
    setClassTeacher(false);
    setErrors({});
    setError(null);
    setTaken(false);
    setClasses(null);
    academicService.classes({ academicYearId: yearId, status: 'active' }).then((d) => setClasses(d.classes), (err) => setError(err.message));
  }, [open, yearId, presetTeacher, presetClass, presetSubjects]);

  const phases = useMemo(() => new Set((classes ?? []).filter((c) => classIds.includes(c.id)).map((c) => c.level.phase)), [classes, classIds]);
  const subjects = (options?.subjects ?? []).filter((s) => s.isActive && (!s.phase || !phases.size || (phases.size === 1 && phases.has(s.phase))));
  const toggle = (list, setList, id, on) => { setList(on ? [...list, id] : list.filter((x) => x !== id)); setTaken(false); setError(null); };
  const teaching = options?.teaching;
  const oneClass = classIds.length === 1 ? (classes ?? []).find((c) => c.id === classIds[0]) : null;
  const model = oneClass ? effectiveTeachingModel(oneClass, teaching) : teaching?.model;
  const allChosen = subjects.length > 0 && subjects.every((x) => subjectIds.includes(x.id));

  async function submit(mode = null) {
    const check = allocationSchema.safeParse({
      teacherId,
      classIds,
      subjectIds: subjectIds.filter((id) => subjects.some((x) => x.id === id)),
      replace: mode === 'replace',
      coTeach: mode === 'share',
      classTeacher: Boolean(oneClass && classTeacher),
    });
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      onDone(await academicService.addAllocations(check.data));
    } catch (err) {
      setTaken(err.code === 'ASSIGNMENT_TAKEN' ? 'subject' : err.code === 'CLASS_TEACHER_TAKEN' ? 'class' : false);
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      size="lg"
      title="Assign a teacher"
      description="Every chosen subject is assigned in every chosen class of this year. A subject not yet in a class's grade is added to that grade as compulsory. Subjects the teacher already has are skipped."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          {taken === 'subject' && teaching?.allowCoTeachers && <Button onClick={() => submit('share')} loading={busy}>Teach alongside</Button>}
          {taken
            ? <Button variant="danger" onClick={() => submit('replace')} loading={busy}>Take over</Button>
            : <Button variant="primary" icon={UserCheck} onClick={() => submit()} loading={busy}>Assign</Button>}
        </>
      }
    >
      <div className={styles.form}>
        {error && <Notification type={taken ? 'warning' : 'error'}>{error}</Notification>}
        <Select
          label="Teacher"
          required
          value={teacherId}
          onChange={(e) => { setTeacherId(e.target.value); setTaken(false); }}
          error={errors.teacherId}
          placeholder="Choose…"
          options={(options?.teachers ?? []).map((t) => ({ value: t.id, label: `${t.name} · ${t.staffNumber}${t.status !== 'active' ? ` (${t.status.replace('_', ' ')})` : ''}` }))}
        />
        <div>
          <h3 className={styles.subhead}>Classes</h3>
          {errors.classIds && <p className={styles.error}>{errors.classIds}</p>}
          {!classes ? <p className={styles.muted}>Loading classes…</p> : classes.length ? (
            <ul className={styles.pickList}>
              {classes.map((c) => <li key={c.id}><Checkbox label={c.name} checked={classIds.includes(c.id)} onChange={(e) => toggle(classIds, setClassIds, c.id, e.target.checked)} /></li>)}
            </ul>
          ) : <p className={styles.muted}>No classes in this year yet.</p>}
        </div>
        {model && <p className={styles.muted}>{oneClass ? `${oneClass.name} · ` : ''}{MODEL_HINTS[model]}</p>}
        <Checkbox
          label={oneClass ? `Also class teacher of ${oneClass.name}` : 'Also class teacher (choose one class)'}
          checked={Boolean(oneClass && classTeacher)}
          disabled={!oneClass}
          onChange={(e) => { setClassTeacher(e.target.checked); setTaken(false); setError(null); }}
        />
        <div>
          <div className={styles.subheadRow}>
            <h3 className={styles.subhead}>Subjects</h3>
            {subjects.length > 1 && (
              <Button size="sm" variant="ghost" onClick={() => setSubjectIds(allChosen ? [] : subjects.map((x) => x.id))}>{allChosen ? 'Clear all' : 'Choose all'}</Button>
            )}
          </div>
          {errors.subjectIds && <p className={styles.error}>{errors.subjectIds}</p>}
          {classTeacher && oneClass && <p className={styles.muted}>Subjects are optional for a class teacher ({TEACHING_MODEL_SHORT[model]}).</p>}
          {phases.size > 1 && <p className={styles.muted}>Primary and secondary classes are both chosen: only subjects taught in both are listed.</p>}
          {subjects.length ? (
            <ul className={styles.pickList}>
              {subjects.map((s) => <li key={s.id}><Checkbox label={`${s.name} (${s.code})`} checked={subjectIds.includes(s.id)} onChange={(e) => toggle(subjectIds, setSubjectIds, s.id, e.target.checked)} /></li>)}
            </ul>
          ) : <p className={styles.muted}>No active subjects. Register subjects first.</p>}
        </div>
      </div>
    </Modal>
  );
}
