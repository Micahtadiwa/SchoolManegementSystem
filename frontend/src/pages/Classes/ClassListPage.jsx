import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Archive, ArchiveRestore, Pencil, Plus, RotateCcw, School } from 'lucide-react';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ClassForm from './components/ClassForm.jsx';
import ClassTable from './components/ClassTable.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import SearchAndFilter from './components/SearchAndFilter.jsx';
import { refreshAcademicOptions, useAcademicOptions, useYearParam } from './useAcademicOptions.js';
import styles from './Classes.module.css';

const DEFAULTS = { q: '', levelId: '', status: 'active', noTeacher: 'false' };

/** All classes of a year: filters in the address bar, create, edit, archive and restore. */
export default function ClassListPage() {
  const { options } = useAcademicOptions();
  const [yearId, setYearId, year] = useYearParam(options);
  const manage = options?.canManage && year && !year.archivedAt;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, params.get(k) ?? DEFAULTS[k]])), [params]);
  const [search, setSearch] = useState(filters.q);
  const q = useDebouncedValue(search, 300);
  const setFilter = useCallback(
    (changes) => setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(changes)) (v && v !== DEFAULTS[k] ? n.set(k, v) : n.delete(k));
      return n;
    }, { replace: true }),
    [setParams],
  );
  useEffect(() => { if (q !== filters.q) setFilter({ q }); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = { academicYearId: yearId, levelId: filters.levelId, status: filters.status, noTeacher: filters.noTeacher, q: filters.q };
  const { data, error, loading, reload } = useAsync(() => (options && yearId ? academicService.classes(query) : null), `${JSON.stringify(query)}:${Boolean(options)}`);
  const [editing, setEditing] = useState(null); // null | 'new' | class row
  const [confirm, setConfirm] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (params.get('new') === '1' && options?.canManage) {
      setEditing('new');
      setParams((p) => { const n = new URLSearchParams(p); n.delete('new'); return n; }, { replace: true });
    }
  }, [params, options, setParams]);

  async function save(body) {
    if (editing === 'new') {
      const c = await academicService.createClass(body);
      setEditing(null);
      refreshAcademicOptions();
      navigate(`/classes/${c.id}`, { state: { notice: `${c.name} was created.` } });
      return;
    }
    const c = await academicService.updateClass(editing.id, body);
    setEditing(null);
    setNotice(`${c.name} was saved.`);
    reload();
  }

  async function runConfirm() {
    const { kind, cls } = confirm;
    if (kind === 'archive') await academicService.archiveClass(cls.id);
    else await academicService.restoreClass(cls.id);
    setConfirm(null);
    setNotice(`${cls.name} was ${kind === 'archive' ? 'archived' : 'restored'}.`);
    reload();
  }

  const active = filters.q || filters.levelId || filters.status !== 'active' || filters.noTeacher === 'true';
  const levels = (options?.levels ?? []).filter((l) => l.isActive);
  return (
    <ClassesPageFrame
      title="Classes & streams"
      description="Classes of the selected academic year with their class teacher and how full they are."
      years={options?.years}
      yearId={yearId}
      onYearChange={setYearId}
      actions={manage && <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>New class</Button>}
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {year?.archivedAt && <Notification type="info">{year.name} is archived: its classes are read-only.</Notification>}
      <SearchAndFilter
        value={search}
        onChange={setSearch}
        placeholder="Class name, stream or room"
        active={active}
        onClear={() => { setSearch(''); setFilter({ q: '', levelId: '', status: 'active', noTeacher: 'false' }); }}
      >
        <Select label="Grade / form" value={filters.levelId} onChange={(e) => setFilter({ levelId: e.target.value })} placeholder="All grades" options={levels.map((l) => ({ value: String(l.id), label: l.name }))} />
        <Select label="Status" value={filters.status} onChange={(e) => setFilter({ status: e.target.value })} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }, { value: 'all', label: 'All' }]} />
        <Select label="Class teacher" value={filters.noTeacher} onChange={(e) => setFilter({ noTeacher: e.target.value })} options={[{ value: 'false', label: 'Any' }, { value: 'true', label: 'Not assigned' }]} />
      </SearchAndFilter>

      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load classes">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {options && !yearId && (
        <EmptyState icon={School} title="No academic year yet" actions={options.canManage && <Button variant="primary" to="/classes/years?new=1">Create the academic year</Button>}>
          Classes belong to an academic year. Create one first.
        </EmptyState>
      )}
      {(loading || !options) && !data && yearId !== null && <LoadingSpinner block label="Loading…" />}
      {data && (
        <Card padded={false}>
          <ClassTable
            classes={data.classes}
            showYear={false}
            empty={active ? 'No classes match these filters.' : 'No classes in this year yet.'}
            actions={
              manage
                ? (c) => (
                    <span className={styles.rowActions}>
                      {!c.archivedAt && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(c)}>Edit</Button>}
                      {!c.archivedAt
                        ? <Button size="sm" variant="ghost" icon={Archive} onClick={() => setConfirm({ kind: 'archive', cls: c })}>Archive</Button>
                        : <Button size="sm" variant="ghost" icon={ArchiveRestore} onClick={() => setConfirm({ kind: 'restore', cls: c })}>Restore</Button>}
                    </span>
                  )
                : null
            }
          />
        </Card>
      )}

      <ClassForm open={Boolean(editing)} cls={editing === 'new' ? null : editing} yearId={yearId} options={options} onClose={() => setEditing(null)} onSave={save} />
      <ConfirmationModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
        tone={confirm?.kind === 'archive' ? 'danger' : 'primary'}
        title={confirm ? `${confirm.kind === 'archive' ? 'Archive' : 'Restore'} ${confirm.cls.name}?` : ''}
        confirmLabel={confirm?.kind === 'archive' ? 'Archive' : 'Restore'}
      >
        {confirm?.kind === 'archive'
          ? 'The class keeps its history (former students, subjects) but takes no new students. A class with current students cannot be archived: move them first.'
          : 'The class can take students again.'}
      </ConfirmationModal>
    </ClassesPageFrame>
  );
}
