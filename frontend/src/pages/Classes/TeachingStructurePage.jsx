import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AlertTriangle, BookOpen, Contact, RotateCcw, Settings, UserCog, UserPlus, Users } from 'lucide-react';
import { TEACHING_MODEL_SHORT } from '@smc/shared';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import AssignTeacherModal from './components/AssignTeacherModal.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import TeacherAssignmentForm from './components/TeacherAssignmentForm.jsx';
import { useAcademicOptions, useYearParam } from './useAcademicOptions.js';
import styles from './Classes.module.css';
import t from './TeachingStructure.module.css';

const VIEWS = [
  { value: 'classes', label: 'By class' },
  { value: 'teachers', label: 'Teacher workloads' },
];
const FILTERS = [
  { value: 'all', label: 'All classes' },
  { value: 'no_class_teacher', label: 'No class teacher' },
  { value: 'unassigned', label: 'Unassigned subjects' },
];

/**
 * Classes → Teaching structure: for one academic year, every class with its
 * teaching model, class teacher (shown apart) and who teaches each subject;
 * assign, change or remove from here, one at a time or in bulk. Teacher
 * workloads on the second view.
 */
export default function TeachingStructurePage() {
  const { options } = useAcademicOptions();
  const [yearId, setYearId] = useYearParam(options);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'teachers' ? 'teachers' : 'classes';
  const filter = FILTERS.some((f) => f.value === params.get('show')) ? params.get('show') : 'all';
  const setParam = (k, v, def) => setParams((p) => { const n = new URLSearchParams(p); if (v === def) n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const { data, error, loading, reload } = useAsync(() => (yearId ? academicService.teachingStructure(yearId) : null), String(yearId));
  const [notice, setNotice] = useState(null);
  const [bulk, setBulk] = useState(null); // { classId?, teacherId?, subjectIds? }
  const [one, setOne] = useState(null); // { cls, subject } | { cls, classTeacher: true }

  const manage = data?.canManage;
  const done = (message) => { setNotice(message); setBulk(null); setOne(null); reload(); };
  const classes = (data?.classes ?? []).filter((c) => (filter === 'no_class_teacher' ? !c.classTeacher : filter === 'unassigned' ? c.unassigned > 0 : true));

  const teacherColumns = [
    { key: 'name', header: 'Teacher', primary: true, render: (r) => <span className={styles.rowMain}><strong>{r.name}</strong><span className={styles.small}>{r.staffNumber}</span></span> },
    { key: 'ct', header: 'Class teacher of', render: (r) => r.classTeacherOf.map((c) => c.name).join(', ') || '—' },
    { key: 'lessons', header: 'Class-subjects', align: 'right', render: (r) => <span className={styles.num}>{r.lessons}{r.heavy && <> <Badge tone="accent">Heavy</Badge></>}</span> },
    { key: 'classes', header: 'Classes', align: 'right', render: (r) => <span className={styles.num}>{r.classes}</span> },
    { key: 'subjects', header: 'Subjects', align: 'right', render: (r) => <span className={styles.num}>{r.subjects}</span> },
    { key: 'status', header: 'Status', render: (r) => (r.status === 'active' ? <Badge tone="success" dot>Active</Badge> : <Badge tone="accent">{r.status.replace('_', ' ')}</Badge>) },
    ...(manage ? [{ key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', render: (r) => <Button size="sm" variant="ghost" icon={UserPlus} onClick={() => setBulk({ teacherId: r.id })}>Assign</Button> }] : []),
  ];

  const s = data?.summary;
  return (
    <ClassesPageFrame
      title="Teaching structure"
      description="Who looks after each class and who teaches each subject, year by year. Teachers' access to registers, marks and timetables follows these assignments."
      years={options?.years}
      yearId={yearId}
      onYearChange={setYearId}
      actions={manage && <Button variant="primary" icon={UserPlus} onClick={() => setBulk({})}>Assign teacher</Button>}
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load the teaching structure">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {loading && !data && <LoadingSpinner block label="Loading…" />}

      {data && (
        <>
          <dl className={t.summary}>
            <div><dt>Classes</dt><dd>{s.classes}</dd></div>
            <div className={s.withoutClassTeacher ? t.flag : undefined}><dt>Without a class teacher</dt><dd>{s.withoutClassTeacher}</dd></div>
            <div className={s.unassignedSubjects ? t.flag : undefined}><dt>Subjects without a teacher</dt><dd>{s.unassignedSubjects}</dd></div>
            <div><dt>Teachers with duties</dt><dd>{s.teachers}</dd></div>
          </dl>
          <p className={styles.small}>
            School default: <strong>{TEACHING_MODEL_SHORT[data.settings.model]}</strong>
            {data.settings.allowCoTeachers ? ' · subjects can be shared by several teachers' : ' · one teacher per subject in a class'}.{' '}
            <Link className={styles.link} to="/settings?tab=academic"><Settings size={13} aria-hidden="true" /> Academic structure settings</Link>
          </p>

          <div className={styles.toolbar}>
            <SegmentedControl label="View" hideLabel options={VIEWS} value={view} onChange={(v) => setParam('view', v, 'classes')} />
            {view === 'classes' && <SegmentedControl label="Show" hideLabel size="sm" options={FILTERS} value={filter} onChange={(v) => setParam('show', v, 'all')} />}
          </div>

          {view === 'teachers' ? (
            <Card title="Teacher workloads" icon={Users} padded={false}>
              <DataTable columns={teacherColumns} rows={data.teachers} caption="Teacher workloads" empty="No teacher has duties this year yet." />
            </Card>
          ) : !classes.length ? (
            <p className={styles.muted}>{data.classes.length ? 'No classes match.' : <>No classes in {data.year?.name ?? 'this year'} yet. <Link className={styles.link} to="/classes/list">Add classes</Link>.</>}</p>
          ) : (
            <div className={t.classes}>
              {classes.map((c) => (
                <ClassCard
                  key={c.id}
                  c={c}
                  manage={manage}
                  onBulk={() => setBulk({ classId: c.id, subjectIds: c.subjects.filter((x) => !x.teacher).map((x) => x.id) })}
                  onClassTeacher={() => setOne({ cls: c, classTeacher: true })}
                  onSubject={(subject) => setOne({ cls: c, subject })}
                />
              ))}
            </div>
          )}
        </>
      )}

      <TeacherAssignmentForm
        open={Boolean(bulk)}
        yearId={yearId}
        options={options}
        teacherId={bulk?.teacherId}
        classId={bulk?.classId}
        subjectIds={bulk?.subjectIds}
        onClose={() => setBulk(null)}
        onDone={(r) => done([
          `${r.added} subject${r.added === 1 ? '' : 's'} assigned`,
          r.skipped ? `${r.skipped} already assigned` : null,
          r.replaced ? `${r.replaced} taken over` : null,
          r.shared ? `${r.shared} shared` : null,
          r.classTeacherSet ? 'class teacher set' : null,
        ].filter(Boolean).join(', ') + '.' + (r.warnings.length ? ` Note: ${r.warnings.join(' ')}` : ''))}
      />
      <AssignTeacherModal
        open={Boolean(one)}
        title={one ? (one.classTeacher ? `Class teacher of ${one.cls.name}` : `${one.subject.name} in ${one.cls.name}`) : ''}
        description={one?.classTeacher ? 'Looks after the class: register, reports, parents. Doesn’t make them the teacher of any subject.' : 'Who teaches this subject in this class. They can enter its marks.'}
        teachers={options?.teachers}
        currentId={one ? (one.classTeacher ? one.cls.classTeacher?.id : one.subject.teacher?.id) : null}
        onClose={() => setOne(null)}
        onSave={async (teacherId, replace) => {
          if (one.classTeacher) await academicService.setClassTeacher(one.cls.id, teacherId, replace);
          else await academicService.setSubjectTeacher(one.cls.id, one.subject.id, teacherId, replace);
          done(teacherId ? 'Saved.' : 'Removed.');
        }}
      />
    </ClassesPageFrame>
  );
}

function ClassCard({ c, manage, onBulk, onClassTeacher, onSubject }) {
  const columns = [
    { key: 'subject', header: 'Subject', primary: true, render: (x) => <span className={styles.rowMain}><strong>{x.name}</strong>{!x.offered && <span className={styles.small}>Not in {c.level.name} subjects</span>}</span> },
    {
      key: 'teacher',
      header: 'Teacher',
      render: (x) => (x.teacher ? (
        <span className={styles.rowMain}>
          <span>{x.teacher.name}{c.classTeacher?.id === x.teacher.id && <span className={t.tag}>class teacher</span>}</span>
          {x.coTeachers.map((co) => <span key={co.id} className={styles.small}>+ {co.name}</span>)}
        </span>
      ) : <Badge tone="accent">No teacher</Badge>),
    },
    ...(manage ? [{ key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', render: (x) => <Button size="sm" variant="ghost" icon={UserCog} onClick={() => onSubject(x)}>{x.teacher ? 'Change' : 'Assign'}</Button> }] : []),
  ];
  return (
    <Card
      title={<Link className={styles.link} to={`/classes/${c.id}?tab=teachers`}>{c.name}</Link>}
      subtitle={`${c.level.name} · ${c.students} student${c.students === 1 ? '' : 's'}`}
      icon={BookOpen}
      actions={<Badge tone={c.teachingModel ? 'primary' : 'neutral'}>{TEACHING_MODEL_SHORT[c.effectiveTeachingModel]}{c.teachingModel ? '' : ' (default)'}</Badge>}
      padded={false}
    >
      <div className={t.classTeacher}>
        <Contact size={16} aria-hidden="true" />
        <span className={t.ctText}>
          <span className={styles.small}>Class teacher</span>
          {c.classTeacher ? <strong>{c.classTeacher.name}</strong> : <span className={t.warn}><AlertTriangle size={14} aria-hidden="true" /> None yet</span>}
          {c.classTeacher && <span className={styles.small}>{c.classTeacherSubjects ? `Also teaches ${c.classTeacherSubjects} subject${c.classTeacherSubjects === 1 ? '' : 's'} here` : 'Teaches no subject here'}</span>}
        </span>
        {manage && <Button size="sm" variant="ghost" onClick={onClassTeacher}>{c.classTeacher ? 'Change' : 'Assign'}</Button>}
      </div>
      <DataTable columns={columns} rows={c.subjects} caption={`Subjects of ${c.name}`} empty={`No subjects for ${c.level.name} yet. Choose them under Subjects.`} />
      {manage && c.subjects.length > 0 && (
        <div className={t.cardFoot}>
          <span className={styles.small}>{c.unassigned ? `${c.unassigned} without a teacher` : 'Every subject has a teacher'}</span>
          <Button size="sm" icon={UserPlus} onClick={onBulk}>Assign several</Button>
        </div>
      )}
    </Card>
  );
}
