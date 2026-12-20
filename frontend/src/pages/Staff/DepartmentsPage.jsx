import { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { staffService } from '../../services/staffService.js';
import Button from '../../components/common/Button.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import DepartmentCard from './components/DepartmentCard.jsx';
import DepartmentModal from './components/DepartmentModal.jsx';
import StaffPageFrame from './components/StaffPageFrame.jsx';
import StaffTable from './components/StaffTable.jsx';
import { refreshStaffOptions } from './useStaffOptions.js';
import styles from './StaffPages.module.css';

const KINDS = [
  { value: 'all', label: 'All' },
  { value: 'academic', label: 'Academic' },
  { value: 'support', label: 'Support' },
];

/** Staff of one department. */
function MembersModal({ department, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!department) return;
    setData(null);
    setError(null);
    staffService.department(department.id).then(setData, setError);
  }, [department]);
  return (
    <Modal open={Boolean(department)} onClose={onClose} size="lg" title={department?.name ?? ''} description={data?.head ? `Head: ${data.head.name}` : 'No head of department yet'}>
      {error ? <Notification type="error">{error.message}</Notification> : !data ? <LoadingSpinner block label="Loading…" /> : (
        <StaffTable rows={data.members} hideColumns={['department', 'actions']} empty="No staff in this department yet. Choose the department on a staff member's record." />
      )}
    </Modal>
  );
}

export default function DepartmentsPage() {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [kind, setKind] = useState('all');
  const [editing, setEditing] = useState(undefined); // undefined closed, null new, object edit
  const [viewing, setViewing] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    setError(null);
    staffService.departments().then(setList, setError);
  }, []);
  useEffect(load, [load]);

  async function addSuggested() {
    setBusy('suggested');
    try {
      setList(await staffService.addSuggestedDepartments());
      refreshStaffOptions();
      setNotice({ type: 'success', text: 'Suggested departments added. Rename or deactivate any you don’t need.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  }

  async function toggle(d) {
    setBusy(d.id);
    try {
      const saved = await staffService.updateDepartment(d.id, { name: d.name, kind: d.kind, description: d.description, headId: d.head?.id ?? null, isActive: !d.isActive });
      setList((l) => l.map((x) => (x.id === d.id ? { ...x, ...saved } : x)));
      refreshStaffOptions();
      setNotice({ type: 'success', text: `${d.name} ${saved.isActive ? 'activated' : 'deactivated'}.${!saved.isActive && saved.staffCount ? ' Its staff keep it until you move them.' : ''}` });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  }

  const shown = (list ?? []).filter((d) => kind === 'all' || d.kind === kind);
  return (
    <StaffPageFrame
      actions={<Button variant="primary" icon={Plus} onClick={() => setEditing(null)}>New department</Button>}
    >
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
      {error ? (
        <div className={styles.state}>
          <Notification type="error" title="Could not load departments">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={load}>Try again</Button>
        </div>
      ) : !list ? (
        <LoadingSpinner block label="Loading departments…" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No departments yet"
          actions={
            <>
              <Button variant="primary" icon={Sparkles} loading={busy === 'suggested'} onClick={addSuggested}>Add suggested departments</Button>
              <Button icon={Plus} onClick={() => setEditing(null)}>Create one</Button>
            </>
          }
        >
          Start with the usual ones (Administration, Finance, Human Resources, ICT, Library, Security, Maintenance, General Services and academic departments) or create your own.
        </EmptyState>
      ) : (
        <>
          <div className={styles.toolbar}>
            <SegmentedControl label="Kind of department" hideLabel options={KINDS} value={kind} onChange={setKind} />
            <Button variant="ghost" icon={Sparkles} loading={busy === 'suggested'} onClick={addSuggested}>Add missing suggested departments</Button>
          </div>
          <div className={styles.cards}>
            {shown.map((d) => (
              <DepartmentCard key={d.id} department={d} onView={setViewing} onEdit={setEditing} onToggle={toggle} busy={busy === d.id} />
            ))}
          </div>
        </>
      )}
      <DepartmentModal
        open={editing !== undefined}
        department={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(saved) => {
          setEditing(undefined);
          setList((l) => (l.some((x) => x.id === saved.id) ? l.map((x) => (x.id === saved.id ? saved : x)) : [...l, saved].sort((a, b) => a.name.localeCompare(b.name))));
          refreshStaffOptions();
          setNotice({ type: 'success', text: `${saved.name} saved.` });
        }}
      />
      <MembersModal department={viewing} onClose={() => setViewing(null)} />
    </StaffPageFrame>
  );
}
