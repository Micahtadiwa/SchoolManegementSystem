import { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import Button from '../../../components/common/Button.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';

const TAKEN = new Set(['ASSIGNMENT_TAKEN', 'CLASS_TEACHER_TAKEN']);

/**
 * Choose a teacher for a class (class teacher) or for one subject in a class.
 * When the API says someone else has it (409 …_TAKEN), offers "Take over".
 * onSave(teacherId | null, replace) returns a promise.
 */
export default function AssignTeacherModal({ open, title, description, teachers, currentId, allowNone = true, onClose, onSave }) {
  const [teacherId, setTeacherId] = useState('');
  const [error, setError] = useState(null);
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTeacherId(currentId ?? '');
    setError(null);
    setTaken(false);
  }, [open, currentId]);

  async function save(replace = false) {
    setBusy(true);
    setError(null);
    try {
      await onSave(teacherId || null, replace);
    } catch (err) {
      setError(err.message);
      setTaken(TAKEN.has(err.code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          {taken ? (
            <Button variant="danger" onClick={() => save(true)} loading={busy}>Take over</Button>
          ) : (
            <Button variant="primary" icon={UserCheck} onClick={() => save(false)} loading={busy} disabled={!allowNone && !teacherId}>Save</Button>
          )}
        </>
      }
    >
      {error && <Notification type={taken ? 'warning' : 'error'}>{error}</Notification>}
      <Select
        label="Teacher"
        value={teacherId}
        onChange={(e) => { setTeacherId(e.target.value); setTaken(false); setError(null); }}
        placeholder={allowNone ? 'Nobody (remove)' : 'Choose…'}
        options={(teachers ?? []).map((t) => ({ value: t.id, label: `${t.name} · ${t.staffNumber}${t.status && t.status !== 'active' ? ` (${t.status.replace('_', ' ')})` : ''}` }))}
      />
    </Modal>
  );
}
