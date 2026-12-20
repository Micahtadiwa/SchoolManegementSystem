import { useEffect, useState } from 'react';
import { Archive } from 'lucide-react';
import { ARCHIVE_STATUSES, STUDENT_STATUS_LABELS, studentFullName } from '@smc/shared';
import { studentService } from '../../../services/studentService.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './StudentModals.module.css';

/** Archive a student who has left (kept on record, hidden from the current list). `onDone(updated)`. */
export default function ArchiveStudentModal({ student, open, onClose, onDone }) {
  const [status, setStatus] = useState('withdrawn');
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setStatus('withdrawn');
      setReason('');
      setError(null);
    }
  }, [open]);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onDone(await studentService.archive(student.id, { status, reason }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      size="sm"
      title="Archive student"
      description={student ? `${studentFullName(student)} will be kept on record but removed from the current student list. You can restore them later.` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="archive-form" variant="danger" icon={Archive} loading={saving} loadingText="Archiving…">Archive</Button>
        </>
      }
    >
      <form id="archive-form" onSubmit={submit} noValidate className={styles.form}>
        {error && <Notification type="error">{error}</Notification>}
        <Select
          label="Why is the student leaving?"
          options={ARCHIVE_STATUSES.map((s) => ({ value: s, label: STUDENT_STATUS_LABELS[s] }))}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
        <Input label="Notes" as="textarea" rows={3} maxLength={500} placeholder="e.g. Moved to Bulawayo" value={reason} onChange={(e) => setReason(e.target.value)} />
      </form>
    </Modal>
  );
}
