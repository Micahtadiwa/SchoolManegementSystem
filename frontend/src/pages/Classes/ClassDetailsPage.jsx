import { useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { Archive, ArchiveRestore, ArrowLeft, Pencil, RotateCcw } from 'lucide-react';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ClassDetails, { CLASS_TABS } from './components/ClassDetails.jsx';
import ClassForm from './components/ClassForm.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import { useAcademicOptions } from './useAcademicOptions.js';
import styles from './Classes.module.css';

/** /classes/:id: one class with tabs (the tab lives in ?tab= so links can open it). */
export default function ClassDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const tab = CLASS_TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'overview';
  const setTab = (t) => setParams((p) => { const n = new URLSearchParams(p); if (t === 'overview') n.delete('tab'); else n.set('tab', t); return n; }, { replace: true });
  const { options } = useAcademicOptions();
  const { data, error, loading, reload } = useAsync(() => academicService.class(id), id);
  const [cls, setCls] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice ?? null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const current = cls?.id === id ? cls : data;

  const changed = (updated, message) => {
    setCls(updated);
    setNotice(message);
  };

  return (
    <ClassesPageFrame
      title={current ? current.name : 'Class'}
      description={current ? `${current.level.name}${current.stream ? ` · stream ${current.stream}` : ''} · ${current.academicYear.name}` : ' '}
      actions={
        <>
          <Button variant="ghost" icon={ArrowLeft} to={current ? `/classes/list?year=${current.academicYear.id}` : '/classes/list'}>All classes</Button>
          {current?.canManage && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>}
          {current?.canManage && <Button variant="ghost" icon={Archive} onClick={() => setConfirm('archive')}>Archive</Button>}
          {current?.archivedAt && options?.canManage && !current.academicYear.archivedAt && <Button variant="secondary" icon={ArchiveRestore} onClick={() => setConfirm('restore')}>Restore</Button>}
        </>
      }
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && (
        error.status === 404
          ? <EmptyState title="Class not found" actions={<Button to="/classes/list">All classes</Button>}>It may belong to another school or have been removed.</EmptyState>
          : <div className={styles.state}><Notification type="error" title="Could not load the class">{error.message}</Notification><Button icon={RotateCcw} onClick={reload}>Try again</Button></div>
      )}
      {loading && !current && <LoadingSpinner block label="Loading…" />}
      {current && (
        <>
          {current.archivedAt && <Notification type="info" title="Archived class">This class keeps its history but takes no new students.</Notification>}
          {current.academicYear.archivedAt && <Notification type="info">{current.academicYear.name} is archived: this class is read-only.</Notification>}
          {current.state === 'full' && !current.archivedAt && <div><Badge tone="error">Full</Badge> <span className={styles.muted}>New students are refused until the capacity is raised.</span></div>}
          <ClassDetails cls={current} tab={tab} onTab={setTab} options={options} onChanged={changed} />
        </>
      )}
      <ClassForm
        open={editing}
        cls={current}
        options={options}
        onClose={() => setEditing(false)}
        onSave={async (body) => {
          const updated = await academicService.updateClass(id, body);
          setEditing(false);
          changed(updated, `${updated.name} was saved.`);
        }}
      />
      <ConfirmationModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        tone={confirm === 'archive' ? 'danger' : 'primary'}
        title={`${confirm === 'archive' ? 'Archive' : 'Restore'} ${current?.name ?? ''}?`}
        confirmLabel={confirm === 'archive' ? 'Archive' : 'Restore'}
        onConfirm={async () => {
          const updated = confirm === 'archive' ? await academicService.archiveClass(id) : await academicService.restoreClass(id);
          setConfirm(null);
          changed(updated, `${updated.name} was ${confirm === 'archive' ? 'archived' : 'restored'}.`);
        }}
      >
        {confirm === 'archive' ? 'The class keeps its history but takes no new students. Move current students out first.' : 'The class can take students again.'}
      </ConfirmationModal>
    </ClassesPageFrame>
  );
}
