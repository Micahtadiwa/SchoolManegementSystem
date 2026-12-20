import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Trash2 } from 'lucide-react';
import { WEEKDAY_LABELS } from '@smc/shared';
import { timetableService } from '../../../services/timetableService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import ConfirmationModal from '../../../components/common/ConfirmationModal.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './LessonModal.module.css';

/** Conflicts (block saving) and warnings (don't) from the API's clash check. */
export function ConflictList({ conflicts = [], warnings = [] }) {
  if (!conflicts.length && !warnings.length) return null;
  return (
    <div className={styles.checks}>
      {conflicts.length > 0 && (
        <Notification type="error" title={conflicts.length === 1 ? 'This lesson clashes' : `${conflicts.length} problems`}>
          <ul className={styles.items}>
            {conflicts.map((c, i) => (
              <li key={i}>
                <Ban size={14} aria-hidden="true" />
                <span>{c.message}{c.existing && <span className={styles.existing}> Existing lesson: {c.existing.subject.name}, {c.existing.className}{c.existing.teacher ? `, ${c.existing.teacher.name}` : ''}{c.existing.room ? `, ${c.existing.room.name}` : ''}.</span>}</span>
              </li>
            ))}
          </ul>
        </Notification>
      )}
      {warnings.length > 0 && (
        <Notification type="warning" title="Worth checking">
          <ul className={styles.items}>{warnings.map((w) => <li key={w}><AlertTriangle size={14} aria-hidden="true" /><span>{w}</span></li>)}</ul>
        </Notification>
      )}
    </div>
  );
}

/**
 * Add or edit a lesson of one class. Every change is checked with the API
 * (clashes with teachers, classes and rooms) before Save; Save checks again.
 * lesson = existing lesson, or null with `slot` { day, periodId } for a new one.
 */
export default function LessonModal({ options, timetable, cls, lesson, slot, onClose, onSaved }) {
  const assignment = (subjectId) => options.assignments.find((a) => a.classId === cls.id && a.subjectId === subjectId);
  const [form, setForm] = useState(() => ({
    day: lesson?.day ?? slot.day,
    periodId: lesson?.periodId ?? slot.periodId,
    subjectId: lesson?.subject.id ?? '',
    teacherId: lesson?.teacher?.id ?? '',
    roomId: lesson?.room?.id ?? '',
  }));
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const seq = useRef(0);

  // Offered subjects of the class's grade first, then the rest of its section.
  const offered = new Set(options.offerings.filter((o) => o.levelId === cls.levelId).map((o) => o.subjectId));
  const fits = options.subjects.filter((s) => !s.phase || s.phase === cls.phase);
  const subjectOptions = [
    ...fits.filter((s) => offered.has(s.id)).map((s) => ({ value: s.id, label: s.name, group: `Offered for ${cls.levelName}` })),
    ...fits.filter((s) => !offered.has(s.id)).map((s) => ({ value: s.id, label: s.name, group: 'Other subjects' })),
  ];
  // Teachers assigned to the subject in this class (Classes → Teaching structure) come first.
  const current = form.subjectId ? assignment(form.subjectId) : null;
  const assignedIds = new Set([current?.teacherId, ...(current?.coTeachers ?? []).map((c) => c.staffId)].filter(Boolean));
  const teacherOptions = options.staff
    .map((s) => ({ value: s.id, label: `${s.name}${s.status !== 'active' ? ` · ${s.status.replace('_', ' ')}` : ''}`, group: assignedIds.has(s.id) ? 'Assigned to this subject' : s.staffType === 'teaching' ? 'Other teaching staff' : 'Other staff' }))
    .sort((x, y) => Number(assignedIds.has(y.value)) - Number(assignedIds.has(x.value)));
  const roomOptions = options.rooms.filter((r) => r.isActive || r.id === form.roomId).map((r) => ({ value: r.id, label: `${r.name} (${r.code}) · ${r.capacity} seats`, group: r.roomTypeLabel }));
  const lessonPeriods = options.periods.filter((p) => p.kind === 'lesson');
  const body = { classId: cls.id, day: form.day, periodId: form.periodId, subjectId: form.subjectId, teacherId: form.teacherId || null, roomId: form.roomId || null };

  // Live clash check (debounced; only the latest answer counts).
  useEffect(() => {
    if (!form.subjectId) { setCheck(null); return undefined; }
    const n = ++seq.current;
    setChecking(true);
    const timer = setTimeout(() => {
      timetableService.checkEntry({ timetableId: timetable.id, entryId: lesson?.id ?? null, ...body })
        .then((res) => n === seq.current && setCheck(res))
        .catch((err) => n === seq.current && setCheck({ ok: false, conflicts: [{ message: err.message }], warnings: [] }))
        .finally(() => n === seq.current && setChecking(false));
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.day, form.periodId, form.subjectId, form.teacherId, form.roomId]);

  const set = (k, v) => {
    setError(null);
    setForm((f) => {
      const next = { ...f, [k]: v };
      // Choosing a subject fills in its teacher from Classes & Subjects.
      if (k === 'subjectId' && !f.teacherId) next.teacherId = assignment(v)?.teacherId ?? '';
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setErrors({});
    try {
      const res = lesson ? await timetableService.updateEntry(lesson.id, body) : await timetableService.createEntry({ timetableId: timetable.id, ...body });
      onSaved(lesson ? 'Lesson updated.' : 'Lesson added.', res.warnings);
    } catch (err) {
      if (err.details?.conflicts) setCheck({ ok: false, conflicts: err.details.conflicts, warnings: err.details.warnings ?? [] });
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
    }
  };

  const blocked = check && !check.ok;
  return (
    <>
      <Modal
        open={!confirmDelete}
        onClose={onClose}
        size="md"
        title={lesson ? 'Edit lesson' : 'Add a lesson'}
        description={`${cls.name} · ${timetable.term.name}, ${timetable.academicYear.name}`}
        footer={
          <>
            {lesson && <Button variant="ghost" icon={Trash2} onClick={() => setConfirmDelete(true)} className={styles.deleteBtn}>Remove</Button>}
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={saving} disabled={!form.subjectId || blocked || checking} onClick={save}>{lesson ? 'Save changes' : 'Add lesson'}</Button>
          </>
        }
      >
        <div className={styles.form}>
          {error && !check?.conflicts?.length && <Notification type="error">{error}</Notification>}
          <div className={styles.row}>
            <Select label="Day" value={form.day} options={options.schoolDays.map((d) => ({ value: d, label: WEEKDAY_LABELS[d] }))} onChange={(e) => set('day', e.target.value)} />
            <Select label="Period" value={form.periodId} options={lessonPeriods.map((p) => ({ value: p.id, label: `${p.name} (${p.startTime}–${p.endTime})` }))} onChange={(e) => set('periodId', e.target.value)} />
          </div>
          <Select label="Subject" required value={form.subjectId} placeholder="Choose a subject" options={subjectOptions} onChange={(e) => set('subjectId', e.target.value)} error={errors.subjectId} />
          <Select label="Teacher" value={form.teacherId} placeholder="No teacher yet" options={teacherOptions} onChange={(e) => set('teacherId', e.target.value)} error={errors.teacherId} />
          <Select label={`Room${options.roomRequired ? '' : ' (optional)'}`} value={form.roomId} placeholder={options.roomRequired ? 'Choose a room' : 'No room'} options={roomOptions} onChange={(e) => set('roomId', e.target.value)} error={errors.roomId} hint={`${cls.name} has ${cls.students} student${cls.students === 1 ? '' : 's'}.`} />
          <div aria-live="polite">
            {checking && <p className={styles.status}>Checking for clashes…</p>}
            {!checking && check?.ok && <p className={`${styles.status} ${styles.ok}`}><CheckCircle2 size={14} aria-hidden="true" /> No clashes.</p>}
            {check && <ConflictList conflicts={check.conflicts} warnings={check.warnings} />}
          </div>
        </div>
      </Modal>
      <ConfirmationModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Remove this lesson?"
        confirmLabel="Remove lesson"
        onConfirm={async () => { await timetableService.deleteEntry(lesson.id); onSaved('Lesson removed.'); }}
      >
        {lesson?.subject.name} for {cls.name} on {WEEKDAY_LABELS[lesson?.day]} is taken off the timetable.
      </ConfirmationModal>
    </>
  );
}
