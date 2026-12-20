import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AlertTriangle, Download, RotateCcw, Trash2, UserCog, UserPlus, Users } from 'lucide-react';
import { HEAVY_WORKLOAD_LESSONS } from '@smc/shared';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { downloadCsv } from '../../utils/csv.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import SearchAndFilter from './components/SearchAndFilter.jsx';
import TeacherAssignmentForm from './components/TeacherAssignmentForm.jsx';
import { useAcademicOptions, useYearParam } from './useAcademicOptions.js';
import styles from './Classes.module.css';

const VIEWS = [
  { value: 'table', label: 'Allocation table' },
  { value: 'teachers', label: 'By teacher' },
  { value: 'gaps', label: 'Not yet assigned' },
];
const PAGE_SIZE = 50;

/** Who teaches what: the allocation table, workload per teacher, and subjects nobody teaches yet. */
export default function AllocationsPage() {
  const { options } = useAcademicOptions();
  const [yearId, setYearId, year] = useYearParam(options);
  const manage = options?.canManage && year && !year.archivedAt;
  const [params, setParams] = useSearchParams();
  const view = VIEWS.some((v) => v.value === params.get('view')) ? params.get('view') : 'table';
  const setView = (v) => setParams((p) => { const n = new URLSearchParams(p); if (v === 'table') n.delete('view'); else n.set('view', v); return n; }, { replace: true });
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const [f, setF] = useState({ teacherId: '', levelId: '', subjectId: '' });
  const [page, setPage] = useState(1);
  const query = useMemo(() => ({ academicYearId: yearId, ...f, q, page, pageSize: PAGE_SIZE }), [yearId, f, q, page]);
  const { data, error, loading, reload } = useAsync(() => (options && yearId ? academicService.allocations(query) : null), `${JSON.stringify(query)}:${Boolean(options)}`);
  const [assigning, setAssigning] = useState(null); // null | { teacherId?, classId? }
  const [removing, setRemoving] = useState(null);
  const [notice, setNotice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const setFilter = (k, v) => { setF((x) => ({ ...x, [k]: v })); setPage(1); };

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const all = await academicService.allocations({ ...query, page: 1, pageSize: 200 });
      const rows = [...all.rows];
      for (let p = 2; p <= Math.ceil(all.total / 200); p += 1) rows.push(...(await academicService.allocations({ ...query, page: p, pageSize: 200 })).rows);
      downloadCsv(`Teacher allocations ${year?.name ?? ''}.csv`, [
        { header: 'Teacher', value: (r) => r.teacher.name },
        { header: 'Staff number', value: (r) => r.teacher.staffNumber },
        { header: 'Subject', value: (r) => r.subject.name },
        { header: 'Subject code', value: (r) => r.subject.code },
        { header: 'Grade / form', value: (r) => r.level.name },
        { header: 'Class', value: (r) => r.class.name },
        { header: 'Stream', value: (r) => r.stream },
        { header: 'Role', value: (r) => (r.coTeacher ? 'Shares the subject' : 'Subject teacher') },
        { header: 'Academic year', value: () => year?.name },
      ], rows);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const columns = [
    { key: 'teacher', header: 'Teacher', primary: true, render: (r) => <span className={styles.rowMain}><strong>{r.teacher.name}</strong>{r.coTeacher && <span className={styles.small}>Shares this subject</span>}{r.teacher.status !== 'active' && <span className={styles.small}>{r.teacher.status.replace('_', ' ')}</span>}</span> },
    { key: 'staffNumber', header: 'Staff no.', render: (r) => <span className={styles.num}>{r.teacher.staffNumber}</span> },
    { key: 'subject', header: 'Subject', render: (r) => `${r.subject.name} (${r.subject.code})` },
    { key: 'level', header: 'Grade / form', render: (r) => r.level.name },
    { key: 'class', header: 'Class', render: (r) => <Link className={styles.link} to={`/classes/${r.class.id}?tab=subjects`}>{r.class.name}</Link> },
    { key: 'stream', header: 'Stream', render: (r) => r.stream ?? '—' },
    { key: 'year', header: 'Year', render: () => year?.name },
    ...(manage ? [{ key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', render: (r) => <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Remove ${r.teacher.name} from ${r.subject.name} in ${r.class.name}`} onClick={() => setRemoving(r)} /> }] : []),
  ];
  const teacherColumns = [
    { key: 'name', header: 'Teacher', primary: true, render: (t) => <span className={styles.rowMain}><strong>{t.name}</strong><span className={styles.small}>{t.staffNumber}</span></span> },
    { key: 'lessons', header: 'Class-subjects', align: 'right', render: (t) => <span className={styles.num}>{t.lessons}{t.lessons > HEAVY_WORKLOAD_LESSONS && <> <Badge tone="accent">Heavy</Badge></>}</span> },
    { key: 'classes', header: 'Classes', align: 'right', render: (t) => <span className={styles.num}>{t.classes}</span> },
    { key: 'subjects', header: 'Subjects', align: 'right', render: (t) => <span className={styles.num}>{t.subjects}</span> },
    { key: 'ct', header: 'Class teacher of', render: (t) => t.classTeacherOf.join(', ') || '—' },
    { key: 'status', header: 'Status', render: (t) => (t.status === 'active' ? <Badge tone="success" dot>Active</Badge> : <Badge tone="accent">{t.status.replace('_', ' ')}</Badge>) },
    { key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', render: (t) => <span className={styles.rowActions}><Button size="sm" variant="ghost" onClick={() => { setFilter('teacherId', t.id); setView('table'); }}>View</Button>{manage && <Button size="sm" variant="ghost" icon={UserPlus} onClick={() => setAssigning({ teacherId: t.id })}>Assign</Button>}</span> },
  ];
  const gapRows = (data?.gaps ?? []).map((g) => ({ ...g, id: `${g.classId}:${g.subjectId}` }));
  const gapColumns = [
    { key: 'class', header: 'Class', primary: true, render: (g) => <Link className={styles.link} to={`/classes/${g.classId}?tab=subjects`}>{g.className}</Link> },
    { key: 'subject', header: 'Subject', render: (g) => g.subjectName },
    ...(manage ? [{ key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', render: (g) => <Button size="sm" variant="ghost" icon={UserPlus} onClick={() => setAssigning({ classId: g.classId })}>Assign</Button> }] : []),
  ];

  const levels = (options?.levels ?? []).filter((l) => l.isActive);
  return (
    <ClassesPageFrame
      title="Teacher allocations"
      description="Class teachers and subject teachers for the year. Shared with Teachers & Staff: a change here shows on the teacher's profile."
      years={options?.years}
      yearId={yearId}
      onYearChange={(id) => { setYearId(id); setPage(1); }}
      actions={manage && <Button variant="primary" icon={UserPlus} onClick={() => setAssigning({})}>Assign teacher</Button>}
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {exportError && <Notification type="error" title="Export failed" onClose={() => setExportError(null)}>{exportError}</Notification>}
      <div className={styles.toolbar}>
        <SegmentedControl label="View" hideLabel options={VIEWS} value={view} onChange={setView} />
        {view === 'table' && <Button variant="secondary" icon={Download} onClick={exportCsv} loading={exporting} disabled={!data?.total}>Export CSV</Button>}
      </div>
      {view === 'table' && (
        <SearchAndFilter value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Teacher, staff number, subject or class" active={Boolean(search || f.teacherId || f.levelId || f.subjectId)} onClear={() => { setSearch(''); setF({ teacherId: '', levelId: '', subjectId: '' }); setPage(1); }}>
          <Select label="Teacher" value={f.teacherId} onChange={(e) => setFilter('teacherId', e.target.value)} placeholder="All teachers" options={(options?.teachers ?? []).map((t) => ({ value: t.id, label: t.name }))} />
          <Select label="Grade / form" value={f.levelId} onChange={(e) => setFilter('levelId', e.target.value)} placeholder="All grades" options={levels.map((l) => ({ value: String(l.id), label: l.name }))} />
          <Select label="Subject" value={f.subjectId} onChange={(e) => setFilter('subjectId', e.target.value)} placeholder="All subjects" options={(options?.subjects ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        </SearchAndFilter>
      )}
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load allocations">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {(loading || !options) && !data && <LoadingSpinner block label="Loading…" />}
      {data && data.warnings.length > 0 && (
        <Notification type="warning" title="Check these allocations">
          <ul className={styles.warnList}>{data.warnings.map((w) => <li key={`${w.type}:${w.teacherId}`}>{w.message}</li>)}</ul>
        </Notification>
      )}
      {data && view === 'table' && (
        <>
          <Card padded={false}><DataTable columns={columns} rows={data.rows} caption="Teacher allocations" empty={search || f.teacherId || f.levelId || f.subjectId ? 'No allocations match.' : 'No subject teachers assigned yet.'} /></Card>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          <p className={styles.small}>Lesson clashes are checked in the Timetable, which uses these assignments. This page flags duplicates, heavy workloads and teachers who are away. See the whole picture class by class under <Link className={styles.link} to="/classes/teaching">Teaching structure</Link>.</p>
        </>
      )}
      {data && view === 'teachers' && (
        <Card title="Workload by teacher" icon={Users} padded={false}>
          <DataTable columns={teacherColumns} rows={data.teachers} caption="Teachers" empty="No teacher has subjects this year yet." />
        </Card>
      )}
      {data && view === 'gaps' && (
        <Card title={`Subjects without a teacher (${data.gapCount})`} icon={AlertTriangle} padded={false}>
          <DataTable columns={gapColumns} rows={gapRows} caption="Not yet assigned" empty="Every subject in every class has a teacher." />
        </Card>
      )}

      <TeacherAssignmentForm
        open={Boolean(assigning)}
        yearId={yearId}
        options={options}
        teacherId={assigning?.teacherId}
        classId={assigning?.classId}
        onClose={() => setAssigning(null)}
        onDone={(r) => {
          setAssigning(null);
          setNotice(
            [
              `${r.added} allocation${r.added === 1 ? '' : 's'} saved`,
              r.skipped ? `${r.skipped} already assigned` : null,
              r.replaced ? `${r.replaced} taken over` : null,
              r.shared ? `${r.shared} shared with the current teacher` : null,
              r.classTeacherSet ? 'class teacher set' : null,
              r.offeringsAdded ? `${r.offeringsAdded} subject${r.offeringsAdded === 1 ? '' : 's'} added to grades` : null,
            ].filter(Boolean).join(', ') + '.' + (r.warnings.length ? ` Note: ${r.warnings.join(' ')}` : ''),
          );
          reload();
        }}
      />
      <ConfirmationModal
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        icon={UserCog}
        title={removing ? `Remove ${removing.teacher.name} from ${removing.subject.name} in ${removing.class.name}?` : ''}
        confirmLabel="Remove"
        onConfirm={async () => {
          await academicService.removeAllocation(removing.id);
          setNotice(`${removing.teacher.name} no longer teaches ${removing.subject.name} in ${removing.class.name}.`);
          setRemoving(null);
          reload();
        }}
      >
        The class keeps the subject; it just has no teacher for it until you assign one.
      </ConfirmationModal>
    </ClassesPageFrame>
  );
}
