import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  Eye,
  FilterX,
  GraduationCap,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { GENDERS, GENDER_LABELS, STUDENT_SORTS, STUDENT_STATUSES, STUDENT_STATUS_LABELS, canManageStudents, studentFullName } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { studentService } from '../../services/studentService.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import { STUDENT_STATUS } from '../../utils/status.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Dropdown, { DropdownDivider, DropdownItem } from '../../components/common/Dropdown.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ArchiveStudentModal from './components/ArchiveStudentModal.jsx';
import StudentAvatar from './components/StudentAvatar.jsx';
import TransferClassModal from './components/TransferClassModal.jsx';
import { levelOptions, useStudentOptions } from './useStudentOptions.js';
import styles from './StudentsPage.module.css';

const PAGE_SIZE = 20;
const SORT_LABELS = { name: 'Name (A–Z)', admissionNumber: 'Admission number', recent: 'Newest admissions' };
const VIEWS = [
  { value: 'false', label: 'Current' },
  { value: 'true', label: 'Archived' },
  { value: 'all', label: 'All' },
];
const FILTER_KEYS = ['q', 'status', 'gender', 'levelId', 'stream', 'academicYear', 'archived', 'sort', 'page'];

/** Filters live in the address bar, so Back and shared links keep them. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(
    () => ({
      q: params.get('q') ?? '',
      status: params.get('status') ?? '',
      gender: params.get('gender') ?? '',
      levelId: params.get('levelId') ?? '',
      stream: params.get('stream') ?? '',
      academicYear: params.get('academicYear') ?? '',
      archived: params.get('archived') ?? 'false',
      sort: params.get('sort') ?? 'name',
      page: Math.max(1, Number(params.get('page')) || 1),
    }),
    [params],
  );
  const setFilters = useCallback(
    (changes) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries({ page: 1, ...changes })) {
            const empty = v === '' || v == null || (k === 'page' && v === 1) || (k === 'archived' && v === 'false') || (k === 'sort' && v === 'name');
            if (empty) next.delete(k);
            else next.set(k, String(v));
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const active = FILTER_KEYS.some((k) => !['page', 'sort', 'q'].includes(k) && params.get(k));
  return { filters, setFilters, active };
}

function StatsCards() {
  const [state, setState] = useState({ stats: null, error: null });
  useEffect(() => {
    let cancelled = false;
    studentService.stats().then(
      (stats) => !cancelled && setState({ stats, error: null }),
      (error) => !cancelled && setState({ stats: null, error }),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const { stats, error } = state;
  const loading = !stats && !error;
  const value = (n) => (error ? '—' : formatNumber(n ?? 0));
  return (
    <section className={styles.stats} aria-label="Student figures">
      <DashboardCard icon={Users} label="Total students" value={value(stats?.total)} note={error ? 'Could not load' : 'Currently on the register'} loading={loading} />
      <DashboardCard icon={UserCheck} tone="success" label="Active students" value={value(stats?.active)} note="Attending now" loading={loading} />
      <DashboardCard icon={UserPlus} tone="accent" label="New admissions" value={value(stats?.newAdmissions)} note={stats ? `Since ${formatDate(stats.newAdmissionsSince)}` : ' '} loading={loading} />
      <DashboardCard icon={UserMinus} tone="neutral" label="Withdrawn or transferred" value={value(stats?.withdrawn)} note="Left the school" loading={loading} />
    </section>
  );
}

export default function StudentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = canManageStudents(user.role);
  const { options } = useStudentOptions();
  const { filters, setFilters, active } = useFilters();

  // Search box: typed text updates the URL after a pause.
  const [search, setSearch] = useState(filters.q);
  const debounced = useDebouncedValue(search.trim(), 350);
  useEffect(() => {
    if (debounced !== filters.q) setFilters({ q: debounced });
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const [result, setResult] = useState({ data: null, loading: true, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState(null);
  const [transferring, setTransferring] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const [statsKey, setStatsKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setResult((r) => ({ ...r, loading: true, error: null }));
    const query = { ...filters, pageSize: PAGE_SIZE };
    for (const k of Object.keys(query)) if (query[k] === '') delete query[k];
    studentService.list(query).then(
      (data) => !cancelled && setResult({ data, loading: false, error: null }),
      (error) => !cancelled && setResult((r) => ({ ...r, loading: false, error })),
    );
    return () => {
      cancelled = true;
    };
  }, [filters, reloadKey]);

  const refresh = (text) => {
    setNotice(text ? { type: 'success', text } : null);
    setReloadKey((k) => k + 1);
    setStatsKey((k) => k + 1);
  };

  async function restore(student) {
    try {
      await studentService.restore(student.id);
      refresh(`${studentFullName(student)} has been restored.`);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  const clearFilters = () => {
    setSearch('');
    setFilters({ q: '', status: '', gender: '', levelId: '', stream: '', academicYear: '', archived: 'false' });
  };

  const columns = [
    {
      key: 'name',
      header: 'Student',
      primary: true,
      render: (s) => (
        <Link to={`/students/${s.id}`} className={styles.person}>
          <StudentAvatar student={s} size={34} />
          <span className={styles.personText}>
            <strong>{studentFullName(s)}</strong>
            <span>{s.admissionNumber}</span>
          </span>
        </Link>
      ),
    },
    { key: 'class', header: 'Class', render: (s) => (s.currentClass ? <span title={s.currentClass.academicYear}>{s.currentClass.name}</span> : <span className={styles.muted}>No class</span>) },
    { key: 'gender', header: 'Gender', render: (s) => GENDER_LABELS[s.gender] ?? s.gender },
    {
      key: 'guardian',
      header: 'Main contact',
      render: (s) =>
        s.primaryGuardian ? (
          <span className={styles.personText}>
            <span>{s.primaryGuardian.name}</span>
            <a href={`tel:${s.primaryGuardian.phone}`} className={styles.phone}>{s.primaryGuardian.phone}</a>
          </span>
        ) : (
          <span className={styles.muted}>None</span>
        ),
    },
    { key: 'admitted', header: 'Admitted', render: (s) => formatDate(s.admissionDate) },
    { key: 'status', header: 'Status', render: (s) => <StatusBadge map={STUDENT_STATUS} value={s.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      render: (s) => (
        <Dropdown
          label={`Actions for ${studentFullName(s)}`}
          width={210}
          trigger={(props) => <Button size="sm" variant="ghost" iconOnly icon={MoreHorizontal} aria-label={`Actions for ${studentFullName(s)}`} {...props} />}
        >
          {({ close }) => (
            <>
              <DropdownItem icon={Eye} onClick={() => navigate(`/students/${s.id}`)}>View profile</DropdownItem>
              {canManage && (
                <>
                  <DropdownItem icon={Pencil} onClick={() => navigate(`/students/${s.id}/edit`)}>Edit details</DropdownItem>
                  {!s.archivedAt && <DropdownItem icon={ArrowRightLeft} onClick={() => { close(); setTransferring(s); }}>Transfer class</DropdownItem>}
                  <DropdownDivider />
                  {s.archivedAt ? (
                    <DropdownItem icon={ArchiveRestore} onClick={() => { close(); restore(s); }}>Restore</DropdownItem>
                  ) : (
                    <DropdownItem icon={Archive} tone="danger" onClick={() => { close(); setArchiving(s); }}>Archive</DropdownItem>
                  )}
                </>
              )}
            </>
          )}
        </Dropdown>
      ),
    },
  ];

  const { data, loading, error } = result;
  const total = data?.total ?? 0;
  const noStudentsAtAll = data && total === 0 && !active && !filters.q && filters.archived === 'false';

  return (
    <div className={styles.page}>
      <PageHeader
        icon={GraduationCap}
        title="Students"
        description="Register students, keep their records up to date and place them in classes."
        actions={canManage && <Button variant="primary" icon={UserPlus} to="/students/new">Register student</Button>}
      />

      <StatsCards key={statsKey} />

      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}

      <Card padded={false} className={styles.directory}>
        <div className={styles.toolbar}>
          <div className={styles.searchRow}>
            <Input
              className={styles.search}
              icon={Search}
              type="search"
              aria-label="Search students"
              placeholder="Search by name, admission number, ID or parent's phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <SegmentedControl label="Which students" hideLabel options={VIEWS} value={filters.archived} onChange={(v) => setFilters({ archived: v })} />
          </div>
          <div className={styles.filters}>
            <Select aria-label="Class" placeholder="All classes" options={levelOptions(options?.levels)} value={filters.levelId} onChange={(e) => setFilters({ levelId: e.target.value })} />
            <Select aria-label="Stream" placeholder="All streams" options={(options?.streams ?? []).map((s) => ({ value: s, label: `Stream ${s}` }))} value={filters.stream} onChange={(e) => setFilters({ stream: e.target.value })} />
            <Select aria-label="Academic year" placeholder={options ? `Year: ${options.currentAcademicYear}` : 'Academic year'} options={(options?.academicYears ?? []).map((y) => ({ value: y, label: y }))} value={filters.academicYear} onChange={(e) => setFilters({ academicYear: e.target.value })} />
            <Select aria-label="Status" placeholder="Any status" options={STUDENT_STATUSES.map((s) => ({ value: s, label: STUDENT_STATUS_LABELS[s] }))} value={filters.status} onChange={(e) => setFilters({ status: e.target.value })} />
            <Select aria-label="Gender" placeholder="Any gender" options={GENDERS.map((g) => ({ value: g, label: GENDER_LABELS[g] }))} value={filters.gender} onChange={(e) => setFilters({ gender: e.target.value })} />
            <Select aria-label="Sort by" options={STUDENT_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))} value={filters.sort} onChange={(e) => setFilters({ sort: e.target.value })} />
            {(active || filters.q) && <Button variant="ghost" icon={FilterX} onClick={clearFilters}>Clear</Button>}
          </div>
        </div>

        <div className={styles.results} aria-busy={loading}>
          {error ? (
            <div className={styles.state}>
              <Notification type="error" title="Could not load students">{error.message}</Notification>
              <Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
            </div>
          ) : !data ? (
            <LoadingSpinner block label="Loading students…" />
          ) : noStudentsAtAll ? (
            <EmptyState
              icon={GraduationCap}
              title="No students yet"
              actions={canManage && <Button variant="primary" icon={UserPlus} to="/students/new">Register the first student</Button>}
            >
              {canManage ? 'Registered students appear here, with their class and main contact.' : 'An admin registers students. They will appear here.'}
            </EmptyState>
          ) : (
            <>
              <p className={styles.count} aria-live="polite">
                {loading ? 'Updating…' : `${formatNumber(total)} student${total === 1 ? '' : 's'}`}
              </p>
              <div className={loading ? styles.dim : undefined}>
                <DataTable columns={columns} rows={data.students} caption="Students" empty="No students match these filters." />
              </div>
              <div className={styles.pager}>
                <Pagination page={data.page} pageSize={data.pageSize} total={total} onChange={(page) => setFilters({ page })} />
              </div>
            </>
          )}
        </div>
      </Card>

      <TransferClassModal
        student={transferring}
        open={Boolean(transferring)}
        onClose={() => setTransferring(null)}
        onDone={(s) => {
          setTransferring(null);
          refresh(`${studentFullName(s)} moved to ${s.currentClass?.name}.`);
        }}
      />
      <ArchiveStudentModal
        student={archiving}
        open={Boolean(archiving)}
        onClose={() => setArchiving(null)}
        onDone={(s) => {
          setArchiving(null);
          refresh(`${studentFullName(s)} has been archived.`);
        }}
      />
    </div>
  );
}
