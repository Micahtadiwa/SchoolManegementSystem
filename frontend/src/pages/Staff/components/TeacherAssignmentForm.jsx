import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, GraduationCap, Plus, School, Trash2, UserCheck } from 'lucide-react';
import { SCHOOL_PHASE_LABELS, classTeacherSchema, formatClassName, teachingAssignmentSchema, zodErrorPaths } from '@smc/shared';
import { staffService } from '../../../services/staffService.js';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import ConfirmationModal from '../../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import PlacementFields from '../../Students/components/PlacementFields.jsx';
import { refreshStaffOptions, useStaffOptions } from '../useStaffOptions.js';
import styles from './TeacherAssignmentForm.module.css';

/** Workload figures as small tiles. */
export function WorkloadSummary({ workload }) {
  const items = [
    { label: 'Classes', value: workload.classes, icon: School },
    { label: 'Subjects', value: workload.subjects, icon: BookOpen },
    { label: 'Subject-class lessons', value: workload.lessons, icon: GraduationCap },
    { label: 'Class teacher of', value: workload.classTeacher, icon: UserCheck },
  ];
  return (
    <dl className={styles.workload}>
      {items.map(({ label, value, icon: Icon }) => (
        <div key={label}>
          <dt><Icon size={14} aria-hidden="true" /> {label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A teacher's subjects, classes and class-teacher duties for an academic
 * year: view, add (several subjects in one class at once), take over from
 * another teacher, and remove. Classes are Grade 1–7 and Form 1–6 with streams.
 * `onChange(assignments)` after every change.
 */
export default function TeacherAssignmentForm({ staff, readOnly = false, onChange }) {
  const { options } = useStaffOptions();
  const [year, setYear] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [placement, setPlacement] = useState({ academicYear: '', levelId: '', stream: '' });
  const [picked, setPicked] = useState([]);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(null);
  const [takeOver, setTakeOver] = useState(null); // { kind, message, body }
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    if (options && !year) setYear(options.currentAcademicYear);
  }, [options, year]);

  const load = useCallback(() => {
    if (!year) return;
    setError(null);
    staffService.assignments(staff.id, year).then(setData, setError);
  }, [staff.id, year]);
  useEffect(load, [load]);
  useEffect(() => setPlacement((p) => ({ ...p, academicYear: year ?? '' })), [year]);

  const level = options?.levels.find((l) => String(l.id) === String(placement.levelId));
  const subjects = useMemo(
    () => (options?.subjects ?? []).filter((s) => s.isActive && (!level || !s.phase || s.phase === level.phase)),
    [options, level],
  );
  const taughtHere = new Set(
    (data?.subjects ?? [])
      .filter((a) => level && a.levelId === level.id && (a.stream ?? '') === (placement.stream?.length <= 2 ? placement.stream.toUpperCase() : placement.stream ?? ''))
      .map((a) => a.subjectId),
  );

  const applied = (next, text) => {
    setData(next);
    onChange?.(next);
    setNotice({ type: 'success', text });
    refreshStaffOptions(); // a new class or year may now exist
  };

  async function run(kind, body) {
    setSaving(kind);
    setNotice(null);
    try {
      if (kind === 'subjects') {
        const next = await staffService.addAssignments(staff.id, body);
        setPicked([]);
        applied(next, 'Subjects assigned.');
      } else {
        const next = await staffService.setClassTeacher(staff.id, body);
        applied(next, `Now class teacher of ${className}.`);
      }
      setTakeOver(null);
    } catch (err) {
      if (err.status === 409 && ['ASSIGNMENT_TAKEN', 'CLASS_TEACHER_TAKEN'].includes(err.code) && !body.replace) {
        setTakeOver({ kind, message: err.message, body: { ...body, replace: true } });
      } else {
        const paths = err.details?.paths ?? {};
        setErrors(paths);
        setNotice({ type: 'error', text: Object.values(paths)[0] ?? err.message });
      }
    } finally {
      setSaving(null);
    }
  }

  const className = level ? formatClassName(level.name, placement.stream?.length <= 2 ? placement.stream?.toUpperCase() : placement.stream) : '';

  function addSubjects(e) {
    e.preventDefault();
    const body = { ...placement, subjectIds: picked };
    const check = teachingAssignmentSchema.safeParse(body);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setErrors({});
    run('subjects', check.data);
  }

  function makeClassTeacher() {
    const check = classTeacherSchema.safeParse(placement);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setErrors({});
    run('classTeacher', check.data);
  }

  if (staff.staffType !== 'teaching') {
    return <EmptyState compact icon={GraduationCap} title="Support staff">Subjects and classes are for teaching staff. Change the employee type to teaching to assign them.</EmptyState>;
  }

  const grouped = (data?.subjects ?? []).reduce((acc, a) => {
    (acc[a.className] ??= []).push(a);
    return acc;
  }, {});

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <Select
          label="Academic year"
          options={(options?.academicYears ?? []).map((y) => ({ value: y, label: y === options.currentAcademicYear ? `${y} (current)` : y }))}
          value={year ?? ''}
          onChange={(e) => setYear(e.target.value)}
          className={styles.year}
        />
        {data && <WorkloadSummary workload={data.workload} />}
      </div>

      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
      {error && <Notification type="error" title="Could not load assignments">{error.message}</Notification>}

      <div className={styles.columns}>
        <Card title="Teaching this year" icon={BookOpen}>
          {!data ? <LoadingSpinner block label="Loading…" /> : (
            <div className={styles.stack}>
              {data.classTeacherOf.length > 0 && (
                <div className={styles.duties}>
                  {data.classTeacherOf.map((c) => (
                    <span key={c.classId} className={styles.duty}>
                      <UserCheck size={14} aria-hidden="true" /> Class teacher, <strong>{c.className}</strong>
                      {!readOnly && (
                        <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Stop being class teacher of ${c.className}`} onClick={() => setRemoving({ kind: 'classTeacher', id: c.classId, label: `class teacher of ${c.className}` })} />
                      )}
                    </span>
                  ))}
                </div>
              )}
              {Object.keys(grouped).length === 0 ? (
                <p className={styles.muted}>No subjects assigned for {data.academicYear}.</p>
              ) : (
                <ul className={styles.classes}>
                  {Object.entries(grouped).map(([name, rows]) => (
                    <li key={name}>
                      <span className={styles.className}>{name}</span>
                      <span className={styles.subjects}>
                        {rows.map((a) => (
                          <span key={a.id} className={styles.subject}>
                            {a.subjectName} <span className={styles.code}>{a.subjectCode}</span>{a.shared && <span className={styles.code}> · shared</span>}
                            {!readOnly && (
                              <button type="button" className={styles.remove} aria-label={`Remove ${a.subjectName} in ${name}`} onClick={() => setRemoving({ kind: 'subject', id: a.id, label: `${a.subjectName} in ${name}` })}>
                                <Trash2 size={12} aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>

        {!readOnly && (
          <Card title="Assign subjects and classes" icon={Plus} subtitle="Choose a class, then one or more subjects">
            <form onSubmit={addSubjects} noValidate className={styles.stack}>
              <PlacementFields value={placement} onChange={(k, v) => { setPlacement((p) => ({ ...p, [k]: v })); setErrors({}); }} errors={errors} options={options} />
              <fieldset className={styles.picker}>
                <legend>Subjects{level ? ` for ${SCHOOL_PHASE_LABELS[level.phase] ?? level.phase} classes` : ''}</legend>
                {(options?.subjects ?? []).length === 0 ? (
                  <p className={styles.muted}>No subjects yet. <Link to="/teachers/teaching">Add your subjects</Link> first.</p>
                ) : !level ? (
                  <p className={styles.muted}>Choose a class to see its subjects.</p>
                ) : (
                  <div className={styles.checks}>
                    {subjects.map((s) => (
                      <Checkbox
                        key={s.id}
                        label={taughtHere.has(s.id) ? `${s.name} (already teaching)` : s.name}
                        checked={picked.includes(s.id) || taughtHere.has(s.id)}
                        disabled={taughtHere.has(s.id)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))}
                      />
                    ))}
                  </div>
                )}
                {errors.subjectIds && <p className={styles.error} role="alert">{errors.subjectIds}</p>}
              </fieldset>
              <div className={styles.buttons}>
                <Button icon={UserCheck} onClick={makeClassTeacher} loading={saving === 'classTeacher'} loadingText="Saving…" disabled={!level}>
                  Make class teacher{className ? ` of ${className}` : ''}
                </Button>
                <Button type="submit" variant="primary" icon={Plus} loading={saving === 'subjects'} loadingText="Assigning…" disabled={!picked.length}>
                  Assign {picked.length || ''} subject{picked.length === 1 ? '' : 's'}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>

      <ConfirmationModal
        open={Boolean(takeOver)}
        onClose={() => setTakeOver(null)}
        title="Take over from another teacher?"
        tone="primary"
        confirmLabel="Take over"
        busyLabel="Reassigning…"
        onConfirm={() => run(takeOver.kind, takeOver.body)}
      >
        <p>{takeOver?.message}</p>
      </ConfirmationModal>
      <ConfirmationModal
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title="Remove assignment?"
        confirmLabel="Remove"
        busyLabel="Removing…"
        icon={Trash2}
        onConfirm={async () => {
          const next = removing.kind === 'subject'
            ? await staffService.removeAssignment(staff.id, removing.id)
            : await staffService.removeClassTeacher(staff.id, removing.id);
          setRemoving(null);
          applied(next, 'Assignment removed.');
        }}
      >
        <p>
          {removing?.kind === 'subject'
            ? `${staffName(staff)} will no longer teach ${removing.label}. The class keeps the subject for another teacher.`
            : `${staffName(staff)} will no longer be ${removing?.label}.`}
        </p>
      </ConfirmationModal>
    </div>
  );
}

const staffName = (s) => `${s.firstName} ${s.lastName}`;
