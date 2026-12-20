import { useState } from 'react';
import { Send } from 'lucide-react';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Switch from '../../../components/common/Switch.jsx';
import ConflictWarning from './ConflictWarning.jsx';
import styles from './ExamForms.module.css';

/**
 * Confirms publishing: version, what changed, who is notified, an optional note.
 * preview: GET /exams/:id/publication; onPublish({ note, notify }) → promise.
 */
export default function PublicationModal({ open, onClose, preview, onPublish }) {
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!preview) return null;
  const republish = preview.nextVersion > 1;
  const c = preview.changes;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onPublish({ note, notify });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={republish ? `Publish version ${preview.nextVersion}?` : 'Publish the timetable?'}
      description={preview.exam.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon={Send} onClick={confirm} loading={busy} loadingText="Publishing…">{republish ? 'Publish update' : 'Publish'}</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <p className={styles.muted}>
          Parents and students of the exam's classes will see {preview.snapshot.entries.length} paper{preview.snapshot.entries.length === 1 ? '' : 's'}: date, time, subject, paper and venue. Instructions, documents and invigilators stay private.
        </p>
        {republish && c && (
          <div>
            <strong>Changes since version {preview.lastPublished.version}</strong>
            {c.count === 0 ? (
              <p className={styles.muted}>No papers moved, were added or were removed (other details changed).</p>
            ) : (
              <ul>
                {c.added.map((x) => <li key={`a${x}`}>Added: {x}</li>)}
                {c.moved.map((x) => <li key={`m${x.paper}`}>Moved: {x.paper}, from {x.from} to {x.to}</li>)}
                {c.removed.map((x) => <li key={`r${x}`}>Removed: {x}</li>)}
              </ul>
            )}
          </div>
        )}
        <ConflictWarning warnings={preview.warnings} />
        <Input as="textarea" rows={2} label="Note to families (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        <Switch
          label="Notify parents and students"
          hint={`${preview.recipients} account${preview.recipients === 1 ? '' : 's'} will get an in-app notification.`}
          checked={notify}
          onChange={setNotify}
        />
      </div>
    </Modal>
  );
}
