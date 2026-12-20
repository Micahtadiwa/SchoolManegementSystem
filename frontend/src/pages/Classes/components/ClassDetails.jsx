import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Contact, Download, Info, LayoutGrid, Mail, Phone, UserCog, UserPlus, Users, X } from 'lucide-react';
import { STUDENT_STATUS_LABELS, TEACHING_MODELS, TEACHING_MODEL_DESCRIPTIONS, TEACHING_MODEL_SHORT } from '@smc/shared';
import { academicService } from '../../../services/academicService.js';
import { useAsync } from '../../../hooks/useAsync.js';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import { downloadCsv } from '../../../utils/csv.js';
import { formatDate, formatDateTime, formatNumber } from '../../../utils/format.js';
import Avatar from '../../../components/common/Avatar.jsx';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Pagination from '../../../components/common/Pagination.jsx';
import Select from '../../../components/common/Select.jsx';
import Tabs from '../../../components/common/Tabs.jsx';
import AssignTeacherModal from './AssignTeacherModal.jsx';
import ClassCapacityCard from './ClassCapacityCard.jsx';
import SearchAndFilter from './SearchAndFilter.jsx';
import page from '../Classes.module.css';
import styles from './ClassDetails.module.css';

export const CLASS_TABS = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid },
  { key: 'students', label: 'Students', icon: Users },
  { key: 'subjects', label: 'Subjects', icon: BookOpen },
  { key: 'teachers', label: 'Teachers', icon: UserCog },
  { key: 'info', label: 'Class information', icon: Info },
];
const PAGE_SIZE = 25;

function Overview({ cls, onTab }) {
  return (
    <div className={page.halves}>
      <ClassCapacityCard enrolled={cls.enrolled} capacity={cls.capacity} />
      <Card title="Class teacher" icon={UserCog} actions={<Button size="sm" variant="ghost" onClick={() => onTab('teachers')}>Teachers</Button>}>
        {cls.classTeacher ? (
          <div className={styles.person}>
            <Avatar person={{ name: cls.classTeacher.name }} size={44} />
            <div className={page.rowMain}>
              <strong>{cls.classTeacher.name}</strong>
              <span className={page.small}>{cls.classTeacher.staffNumber}</span>
              {cls.classTeacher.phone && <span className={page.small}><Phone size={12} aria-hidden="true" /> {cls.classTeacher.phone}</span>}
              {cls.classTeacher.email && <span className={page.small}><Mail size={12} aria-hidden="true" /> {cls.classTeacher.email}</span>}
            </div>
          </div>
        ) : (
          <p className={page.muted}>No class teacher assigned yet.</p>
        )}
      </Card>
      <Card title="Students" icon={Users} actions={<Button size="sm" variant="ghost" onClick={() => onTab('students')}>Class list</Button>}>
        <div className={styles.figures}>
          <div><span className={styles.big}>{formatNumber(cls.gender.male)}</span><span className={page.small}>Boys</span></div>
          <div><span className={styles.big}>{formatNumber(cls.gender.female)}</span><span className={page.small}>Girls</span></div>
          <div><span className={styles.big}>{formatNumber(cls.formerStudents)}</span><span className={page.small}>Former students</span></div>
        </div>
      </Card>
      <Card title="Subjects" icon={BookOpen} actions={<Button size="sm" variant="ghost" onClick={() => onTab('subjects')}>All subjects</Button>}>
        <div className={styles.figures}>
          <div><span className={styles.big}>{formatNumber(cls.subjects.length)}</span><span className={page.small}>Subjects</span></div>
          <div><span className={styles.big}>{formatNumber(cls.subjects.length - cls.unassignedSubjects)}</span><span className={page.small}>With a teacher</span></div>
          <div><span className={styles.big}>{formatNumber(cls.unassignedSubjects)}</span><span className={page.small}>No teacher yet</span></div>
        </div>
      </Card>
    </div>
  );
}

function Students({ cls }) {
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const [gender, setGender] = useState('');
  const [status, setStatus] = useState('current');
  const [pageNo, setPageNo] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  useEffect(() => setPageNo(1), [q, gender, status]);
  const query = useMemo(() => ({ q, gender, status: status === 'all' ? '' : status, page: pageNo, pageSize: PAGE_SIZE }), [q, gender, status, pageNo]);
  const { data, error, loading } = useAsync(() => academicService.classStudents(cls.id, query), `${cls.id}:${JSON.stringify(query)}`);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const all = await academicService.classStudents(cls.id, { ...query, page: 1, pageSize: 500 });
      downloadCsv(`${cls.name} ${cls.academicYear.name} students.csv`.replace(/[\\/:*?"<>|]+/g, '-'), [
        { header: 'Admission number', value: (s) => s.admissionNumber },
        { header: 'First name', value: (s) => s.firstName },
        { header: 'Last name', value: (s) => s.lastName },
        { header: 'Gender', value: (s) => s.gender },
        { header: 'Status', value: (s) => STUDENT_STATUS_LABELS[s.status] ?? s.status },
        { header: 'Guardian', value: (s) => s.guardian?.name },
        { header: 'Relationship', value: (s) => s.guardian?.relationship },
        { header: 'Guardian phone', value: (s) => s.guardian?.phone },
        { header: 'Guardian email', value: (s) => s.guardian?.email },
      ], all.students);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'Student',
      primary: true,
      render: (s) => (
        <span className={styles.person}>
          <Avatar person={s} src={s.photoUrl} size={32} />
          <span className={page.rowMain}><Link to={`/students/${s.id}`}>{s.name}</Link></span>
        </span>
      ),
    },
    { key: 'admissionNumber', header: 'Admission no.', render: (s) => <span className={page.num}>{s.admissionNumber}</span> },
    { key: 'gender', header: 'Gender', render: (s) => (s.gender === 'male' ? 'Male' : 'Female') },
    {
      key: 'guardian',
      header: 'Guardian contact',
      render: (s) =>
        s.guardian ? (
          <span className={page.rowMain}>
            <span>{s.guardian.name}{s.guardian.relationship ? <span className={page.small}> · {s.guardian.relationship}</span> : null}</span>
            <span className={page.small}>{s.guardian.phone}</span>
          </span>
        ) : <span className={page.small}>None</span>,
    },
    { key: 'status', header: 'Status', render: (s) => <Badge tone={s.archived ? 'neutral' : s.status === 'active' ? 'success' : 'accent'}>{STUDENT_STATUS_LABELS[s.status] ?? s.status}</Badge> },
  ];

  return (
    <div className={page.stack}>
      <SearchAndFilter
        value={search}
        onChange={setSearch}
        placeholder="Name or admission number"
        active={Boolean(search || gender || status !== 'current')}
        onClear={() => { setSearch(''); setGender(''); setStatus('current'); }}
        actions={<Button variant="secondary" icon={Download} onClick={exportCsv} loading={exporting} disabled={!data?.total}>Export CSV</Button>}
      >
        <Select label="Gender" value={gender} onChange={(e) => setGender(e.target.value)} placeholder="All" options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: 'current', label: 'Current students' }, { value: 'former', label: 'Former (archived)' }, { value: 'all', label: 'All' }]} />
      </SearchAndFilter>
      {exportError && <Notification type="error">{exportError}</Notification>}
      {error && <Notification type="error" title="Could not load the class list">{error.message}</Notification>}
      {loading && !data && <LoadingSpinner block label="Loading…" />}
      {data && (
        <>
          <Card padded={false}><DataTable columns={columns} rows={data.students} caption={`Students of ${cls.name}`} empty={status === 'current' && !search && !gender ? 'No students in this class yet. Register students or move them here from their profile.' : 'No students match.'} /></Card>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPageNo} />
        </>
      )}
    </div>
  );
}

function Subjects({ cls, options, onChanged }) {
  const [assigning, setAssigning] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [coError, setCoError] = useState(null);
  const removeCo = async (s, t) => {
    setCoError(null);
    try {
      onChanged(await academicService.removeCoTeacher(cls.id, s.id, t.id), `${t.name} no longer shares ${s.name}.`);
    } catch (err) {
      setCoError(err.message);
    }
  };
  const teacherCell = (s) => {
    if (!s.teacher) return <Badge tone="accent">No teacher</Badge>;
    return (
      <span className={page.rowMain}>
        <span>{s.teacher.name}</span>
        <span className={page.small}>{s.teacher.staffNumber}</span>
        {s.coTeachers?.map((t) => (
          <span key={t.id} className={page.small}>
            + {t.name}
            {cls.canManage && <Button size="sm" variant="ghost" iconOnly icon={X} aria-label={`Remove ${t.name} from ${s.name}`} onClick={() => removeCo(s, t)} />}
          </span>
        ))}
      </span>
    );
  };
  const columns = [
    { key: 'name', header: 'Subject', primary: true, render: (s) => <span className={page.rowMain}><strong>{s.name}</strong><span className={page.small}>{s.code}</span></span> },
    {
      key: 'type',
      header: 'Type',
      render: (s) => (!s.offered ? <Badge tone="accent">Not in {cls.level.name} subjects</Badge> : s.isCompulsory ? <Badge tone="primary">Compulsory</Badge> : <Badge>Optional</Badge>),
    },
    { key: 'teacher', header: 'Teacher', render: teacherCell },
    ...(cls.canManage ? [{
      key: 'act',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      render: (s) => (s.isActive ? (
        <span className={page.rowActions}>
          <Button size="sm" variant="ghost" icon={UserCog} onClick={() => setAssigning(s)}>{s.teacher ? 'Change' : 'Assign'}</Button>
          {cls.allowCoTeachers && s.teacher && <Button size="sm" variant="ghost" icon={UserPlus} onClick={() => setSharing(s)}>Share</Button>}
        </span>
      ) : <Badge>Inactive</Badge>),
    }] : []),
  ];
  return (
    <div className={page.stack}>
      <p className={page.muted}>
        Subjects come from the {cls.level.name} curriculum for {cls.academicYear.name}. <Link className={page.link} to={`/classes/subjects?year=${cls.academicYear.id}`}>Choose subjects per grade</Link>.
      </p>
      {coError && <Notification type="error" onClose={() => setCoError(null)}>{coError}</Notification>}
      <Card padded={false}><DataTable columns={columns} rows={cls.subjects} caption="Subjects" empty={`No subjects for ${cls.level.name} yet. Add them under Subjects.`} /></Card>
      <AssignTeacherModal
        open={Boolean(sharing)}
        title={sharing ? `Share ${sharing.name} in ${cls.name}` : ''}
        description={sharing ? `Another teacher teaches ${sharing.name} alongside ${sharing.teacher?.name}. Both can enter its marks.` : ''}
        teachers={(options?.teachers ?? []).filter((t) => t.id !== sharing?.teacher?.id && !sharing?.coTeachers?.some((c) => c.id === t.id))}
        allowNone={false}
        onClose={() => setSharing(null)}
        onSave={async (teacherId) => {
          if (!teacherId) return;
          const updated = await academicService.addCoTeacher(cls.id, sharing.id, teacherId);
          setSharing(null);
          onChanged(updated, `${sharing.name} is now shared.`);
        }}
      />
      <AssignTeacherModal
        open={Boolean(assigning)}
        title={assigning ? `${assigning.name} in ${cls.name}` : ''}
        description="Who teaches this subject in this class."
        teachers={options?.teachers}
        currentId={assigning?.teacher?.id}
        onClose={() => setAssigning(null)}
        onSave={async (teacherId, replace) => {
          const updated = await academicService.setSubjectTeacher(cls.id, assigning.id, teacherId, replace);
          setAssigning(null);
          onChanged(updated, teacherId ? `${assigning.name} teacher saved.` : `Teacher removed from ${assigning.name}.`);
        }}
      />
    </div>
  );
}

function Teachers({ cls, options, onChanged }) {
  const [open, setOpen] = useState(false);
  const [modelBusy, setModelBusy] = useState(false);
  const [modelError, setModelError] = useState(null);
  const schoolModel = options?.teaching?.model;
  const setModel = async (value) => {
    setModelBusy(true);
    setModelError(null);
    try {
      onChanged(await academicService.setClassTeachingModel(cls.id, value || null), 'Teaching model saved.');
    } catch (err) {
      setModelError(err.message);
    } finally {
      setModelBusy(false);
    }
  };
  const rows = cls.teachers.map((t) => ({ ...t, id: t.id }));
  const columns = [
    { key: 'name', header: 'Teacher', primary: true, render: (t) => <span className={page.rowMain}><strong>{t.name}</strong><span className={page.small}>{t.staffNumber}</span></span> },
    { key: 'role', header: 'Role', render: (t) => <span className={page.chips}>{t.classTeacher && <Badge tone="primary">Class teacher</Badge>}{t.subjects.length > 0 && <Badge>{t.subjects.length} subject{t.subjects.length === 1 ? '' : 's'}</Badge>}</span> },
    { key: 'subjects', header: 'Subjects', render: (t) => t.subjects.join(', ') || '—' },
  ];
  return (
    <div className={page.stack}>
      <Card
        title="Class teacher"
        icon={Contact}
        actions={cls.canManage && <Button size="sm" variant="secondary" icon={UserCog} onClick={() => setOpen(true)}>{cls.classTeacher ? 'Change' : 'Assign'}</Button>}
      >
        {cls.classTeacher ? <p className={page.muted}><strong>{cls.classTeacher.name}</strong> · {cls.classTeacher.staffNumber}</p> : <p className={page.muted}>No class teacher yet.</p>}
      </Card>
      <Card title="Teaching model" icon={BookOpen}>
        {modelError && <Notification type="error" onClose={() => setModelError(null)}>{modelError}</Notification>}
        <div className={page.stack}>
          {cls.canManage ? (
            <Select
              label="How this class is taught"
              value={cls.teachingModel ?? ''}
              disabled={modelBusy}
              onChange={(e) => setModel(e.target.value)}
              options={[
                { value: '', label: `School default${schoolModel ? ` (${TEACHING_MODEL_SHORT[schoolModel]})` : ''}` },
                ...TEACHING_MODELS.map((m) => ({ value: m, label: TEACHING_MODEL_SHORT[m] })),
              ]}
            />
          ) : <p className={page.muted}><strong>{TEACHING_MODEL_SHORT[cls.effectiveTeachingModel]}</strong>{cls.teachingModel ? '' : ' (school default)'}</p>}
          <p className={page.muted}>{TEACHING_MODEL_DESCRIPTIONS[cls.effectiveTeachingModel]} Subject teachers enter marks only for their own subjects; the class teacher sees the whole class.</p>
        </div>
      </Card>
      <Card title="Everyone teaching this class" icon={UserCog} padded={false}>
        <DataTable columns={columns} rows={rows} caption="Teachers" empty="No teachers yet." />
      </Card>
      <AssignTeacherModal
        open={open}
        title={`Class teacher of ${cls.name}`}
        description="The class teacher looks after the class (register, reports, parents)."
        teachers={options?.teachers}
        currentId={cls.classTeacher?.id}
        onClose={() => setOpen(false)}
        onSave={async (staffId, replace) => {
          const updated = await academicService.setClassTeacher(cls.id, staffId, replace);
          setOpen(false);
          onChanged(updated, staffId ? 'Class teacher saved.' : 'Class teacher removed.');
        }}
      />
    </div>
  );
}

function Information({ cls }) {
  return (
    <Card title="Class information" icon={Info}>
      <DetailList
        columns={2}
        items={[
          { label: 'Class name', value: cls.name },
          { label: 'Grade / form', value: cls.level.name },
          { label: 'Stream', value: cls.stream },
          { label: 'Academic year', value: cls.academicYear.name },
          { label: 'Room', value: cls.room },
          { label: 'Capacity', value: cls.capacity ? `${cls.capacity} students` : null },
          { label: 'Status', value: cls.archivedAt ? `Archived ${formatDate(cls.archivedAt)}` : 'Active' },
          { label: 'Created', value: formatDateTime(cls.createdAt) },
          { label: 'Last changed', value: formatDateTime(cls.updatedAt) },
        ]}
      />
    </Card>
  );
}

/** The tabs of one class: overview, students, subjects, teachers and class information. */
export default function ClassDetails({ cls, tab, onTab, options, onChanged }) {
  return (
    <div className={page.stack}>
      <Tabs tabs={CLASS_TABS.map((t) => (t.key === 'students' ? { ...t, badge: cls.enrolled } : t))} value={tab} onChange={onTab} label="Class sections" idPrefix="class" />
      <div role="tabpanel" id={`class-${tab}-panel`} aria-labelledby={`class-${tab}`}>
        {tab === 'overview' && <Overview cls={cls} onTab={onTab} />}
        {tab === 'students' && <Students cls={cls} />}
        {tab === 'subjects' && <Subjects cls={cls} options={options} onChanged={onChanged} />}
        {tab === 'teachers' && <Teachers cls={cls} options={options} onChanged={onChanged} />}
        {tab === 'info' && <Information cls={cls} />}
      </div>
    </div>
  );
}
