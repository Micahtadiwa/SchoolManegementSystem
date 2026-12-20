import { useEffect, useState } from 'react';
import { Archive } from 'lucide-react';
import { STAFF_LEAVE_REASONS, staffFullName } from '@smc/shared';
import { staffService } from '../../../services/staffService.js';
import { todayIso } from '../../../utils/format.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './StaffForms.module.css';

/** The employee has left: kept on record, hidden from the current directory. `onDone(updated)`. */
export default function ArchiveStaffModal({ staff, open, onClose, onDone }) {
  const [form, setForm] = useState({ reason: 'Resigned', leftOn: todayIso(), notes: '' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ reason: 'Resigned', leftOn: todayIso(), notes: '' });
      setError(null);
    }
  }, [open]);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onDone(await staffService.archive(staff.id, form));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      size="sm"
      title="Archive staff member"
      description={staff ? `${staffFullName(staff)} will move to former staff.` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="archive-staff-form" variant="danger" icon={Archive} loading={saving} loadingText="Archiving…">Archive</Button>
        </>
      }
    >
      <form id="archive-staff-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <Notification type="info">
          They will be removed as head of department and from this year's classes, and their sign-in account will be switched off. Their record and history are kept, and you can restore them later.
        </Notification>
        <div className={styles.grid2}>
          <Select label="Reason for leaving" options={STAFF_LEAVE_REASONS.map((r) => ({ value: r, label: r }))} value={form.reason} onChange={set('reason')} />
          <Input label="Last working day" type="date" value={form.leftOn} onChange={set('leftOn')} />
        </div>
        <Input label="Notes" as="textarea" rows={3} maxLength={400} value={form.notes} onChange={set('notes')} />
      </form>
    </Modal>
  );
}
