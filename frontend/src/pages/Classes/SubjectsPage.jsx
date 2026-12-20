import { useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus, Power, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import SearchAndFilter from './components/SearchAndFilter.jsx';
import SubjectForm from './components/SubjectForm.jsx';
import SubjectTable from './components/SubjectTable.jsx';
import { refreshAcademicOptions, useAcademicOptions, useYearParam } from './useAcademicOptions.js';
import styles from './Classes.module.css';

/** The school's subjects and, for the selected year, the grades that take each one. */
export default function SubjectsPage() {
  const { options } = useAcademicOptions();
  const [yearId, setYearId, year] = useYearParam(options);
  const manage = options?.canManage;
  const { data, error, loading, reload } = useAsync(() => (options ? academicService.subjects(yearId) : null), `${yearId}:${Boolean(options)}`);
  const [search, setSearch] = useState('');
  const [levelId, setLevelId] = useState('');
  const [status, setStatus] = useState('active');
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [notice, setNotice] = useState(null);
  const [adding, setAdding] = useState(false);
  const [failure, setFailure] = useState(null);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.subjects ?? []).filter(
      (s) =>
        (!q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)) &&
        (!levelId || s.levels.some((l) => String(l.levelId) === levelId)) &&
        (status === 'all' || (status === 'active' ? s.isActive : !s.isActive)),
    );
  }, [data, search, levelId, status]);

  const done = (message) => {
    setNotice(message);
    reload();
    refreshAcademicOptions();
  };

  async function save(body, levels) {
    const isNew = editing === 'new';
    const saved = isNew ? await academicService.createSubject(body) : await academicService.updateSubject(editing.id, body);
    let offeringError = null;
    if (levels && year && (isNew ? levels.length : true)) {
      try {
        await academicService.setOfferings(saved.id, { academicYearId: year.id, levels: body.isActive ? levels : [] });
      } catch (err) {
        if (isNew) offeringError = err;
        else throw err;
      }
    }
    setEditing(null);
    done(offeringError ? `${saved.name} was registered, but its grades were not saved: ${offeringError.message}` : `${saved.name} was saved.`);
  }

  async function runConfirm() {
    const { kind, subject } = confirm;
    if (kind === 'delete') await academicService.deleteSubject(subject.id);
    else await academicService.updateSubject(subject.id, { name: subject.name, code: subject.code, phase: subject.phase ?? 'both', isActive: kind === 'activate' });
    setConfirm(null);
    done({ delete: `${subject.name} was deleted.`, deactivate: `${subject.name} is now inactive.`, activate: `${subject.name} is active again.` }[kind]);
  }

  async function addSuggested() {
    setAdding(true);
    setFailure(null);
    try {
      await academicService.addSuggestedSubjects();
      done('Suggested subjects were added. Choose the grades that take each one.');
    } catch (err) {
      setNotice(null);
      setFailure(err.message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <ClassesPageFrame
      title="Subjects"
      description="Register subjects once; each year choose which grades take them and whether they are compulsory."
      years={options?.years}
      yearId={yearId}
      onYearChange={setYearId}
      actions={
        manage && (
          <>
            <Button variant="secondary" icon={Sparkles} onClick={addSuggested} loading={adding}>Add suggested</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Register subject</Button>
          </>
        )
      }
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {failure && <Notification type="error" onClose={() => setFailure(null)}>{failure}</Notification>}
      <SearchAndFilter value={search} onChange={setSearch} placeholder="Subject name or code" active={Boolean(search || levelId || status !== 'active')} onClear={() => { setSearch(''); setLevelId(''); setStatus('active'); }}>
        <Select label="Grade / form" value={levelId} onChange={(e) => setLevelId(e.target.value)} placeholder="All grades" options={(options?.levels ?? []).filter((l) => l.isActive).map((l) => ({ value: String(l.id), label: l.name }))} />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]} />
      </SearchAndFilter>
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load subjects">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {(loading || !options) && !data && <LoadingSpinner block label="Loading…" />}
      {data && !data.subjects.length && (
        <EmptyState icon={BookOpen} title="No subjects yet" actions={manage && <><Button variant="primary" icon={Sparkles} onClick={addSuggested} loading={adding}>Add suggested subjects</Button><Button icon={Plus} onClick={() => setEditing('new')}>Register a subject</Button></>}>
          Add the subjects your school teaches, then choose the grades that take them.
        </EmptyState>
      )}
      {data?.subjects.length > 0 && (
        <Card padded={false}>
          <SubjectTable
            subjects={rows}
            empty="No subjects match these filters."
            actions={
              manage
                ? (s) => (
                    <span className={styles.rowActions}>
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(s)}>Edit</Button>
                      <Button size="sm" variant="ghost" icon={Power} onClick={() => setConfirm({ kind: s.isActive ? 'deactivate' : 'activate', subject: s })}>{s.isActive ? 'Deactivate' : 'Activate'}</Button>
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Delete ${s.name}`} onClick={() => setConfirm({ kind: 'delete', subject: s })} />
                    </span>
                  )
                : null
            }
          />
        </Card>
      )}
      <SubjectForm open={Boolean(editing)} subject={editing === 'new' ? null : editing} year={year} levels={options?.levels} phases={options?.phases} onClose={() => setEditing(null)} onSave={save} />
      <ConfirmationModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
        tone={confirm?.kind === 'activate' ? 'primary' : 'danger'}
        title={confirm && { delete: `Delete ${confirm.subject.name}?`, deactivate: `Deactivate ${confirm.subject.name}?`, activate: `Activate ${confirm.subject.name}?` }[confirm.kind]}
        confirmLabel={confirm && { delete: 'Delete', deactivate: 'Deactivate', activate: 'Activate' }[confirm.kind]}
      >
        {confirm?.kind === 'delete' && 'Only a subject that was never given to a grade or class can be deleted. Otherwise deactivate it so its history stays.'}
        {confirm?.kind === 'deactivate' && 'It stays on past records and current classes, but can no longer be given to grades or teachers.'}
        {confirm?.kind === 'activate' && 'It can be given to grades and teachers again.'}
      </ConfirmationModal>
    </ClassesPageFrame>
  );
}
