import { useState } from 'react';
import { Archive, ArchiveRestore, CheckCircle2, History, Send, Trash2 } from 'lucide-react';
import { TIMETABLE_STATUS_TONES } from '@smc/shared';
import { timetableService } from '../../../services/timetableService.js';
import { useAsync } from '../../../hooks/useAsync.js';
import { formatDateTime } from '../../../utils/format.js';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import ConfirmationModal from '../../../components/common/ConfirmationModal.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Switch from '../../../components/common/Switch.jsx';
import styles from './StatusBar.module.css';

/** Status of a timetable with its publish / archive / restore / delete actions and history (admins). */
export default function StatusBar({ timetable: t, version, onChanged, onDeleted, onProblems }) {
  const detail = useAsync(() => timetableService.get(t.id), `${t.id}|${version}`);
  const [modal, setModal] = useState(null);
  const d = detail.data;
  const after = (msg) => { setModal(null); onChanged(msg); };

  return (
    <div className={styles.bar}>
      <div className={styles.info}>
        <Badge tone={TIMETABLE_STATUS_TONES[t.status]} dot>{t.statusLabel}</Badge>
        {t.status === 'published' && t.changedSincePublish && <Badge tone="accent">Changed since published</Badge>}
        <span className={styles.small}>
          {t.lessons} lesson{t.lessons === 1 ? '' : 's'}
          {t.publishedAt && ` · published ${formatDateTime(t.publishedAt)}${t.publishedBy ? ` by ${t.publishedBy}` : ''}`}
          {t.lastChangedAt && ` · last change ${formatDateTime(t.lastChangedAt)}${t.lastChangedBy ? ` by ${t.lastChangedBy}` : ''}`}
        </span>
        {d?.problems?.length > 0 && <button type="button" className={styles.problemLink} onClick={() => onProblems?.(d.problems)}>{d.problems.length} problem{d.problems.length === 1 ? '' : 's'} to fix</button>}
      </div>
      <div className={styles.actions}>
        <Button size="sm" variant="ghost" icon={History} onClick={() => setModal('history')}>History</Button>
        {t.status === 'archived' ? (
          !t.readOnly || !t.academicYear.archived ? <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => setModal('restore')}>Restore</Button> : null
        ) : (
          <>
            {t.status === 'draft' && !t.publishedAt && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setModal('delete')}>Delete draft</Button>}
            <Button size="sm" variant="secondary" icon={Archive} onClick={() => setModal('archive')}>Archive</Button>
            {(t.status === 'draft' || t.changedSincePublish) && (
              <Button size="sm" variant="primary" icon={Send} onClick={() => setModal('publish')}>{t.status === 'published' ? 'Publish changes' : 'Publish'}</Button>
            )}
          </>
        )}
      </div>

      {modal === 'publish' && <PublishModal timetable={t} detail={d} onClose={() => setModal(null)} onDone={after} />}
      <ConfirmationModal open={modal === 'archive'} onClose={() => setModal(null)} tone="primary" title="Archive this timetable?" confirmLabel="Archive" onConfirm={async () => { await timetableService.archive(t.id); after('Timetable archived. It is read-only now.'); }}>
        It becomes read-only history{t.status === 'published' ? ' and parents and students stop seeing it' : ''}. You can restore it as a draft later.
      </ConfirmationModal>
      <ConfirmationModal open={modal === 'restore'} onClose={() => setModal(null)} tone="primary" title="Restore as a draft?" confirmLabel="Restore" onConfirm={async () => { await timetableService.restore(t.id); after('Timetable restored as a draft.'); }}>
        You can then change it and publish it again.
      </ConfirmationModal>
      <ConfirmationModal open={modal === 'delete'} onClose={() => setModal(null)} title="Delete this draft?" confirmLabel="Delete draft" onConfirm={async () => { await timetableService.remove(t.id); setModal(null); onDeleted?.(); }}>
        Its {t.lessons} lesson{t.lessons === 1 ? '' : 's'} are deleted too. This can’t be undone.
      </ConfirmationModal>
      <Modal open={modal === 'history'} onClose={() => setModal(null)} size="lg" title="Timetable history" description="Who changed and published this timetable, and when.">
        {d?.history?.length ? (
          <ul className={styles.history}>
            {d.history.map((h) => <li key={h.id}><span>{h.summary}</span><span className={styles.small}>{h.by ?? 'Someone'} · {formatDateTime(h.at)}</span></li>)}
          </ul>
        ) : <p className={styles.small}>Nothing recorded yet.</p>}
      </Modal>
    </div>
  );
}

function PublishModal({ timetable: t, detail: d, onClose, onDone }) {
  const [notify, setNotify] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const problems = d?.problems ?? [];
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await timetableService.publish(t.id, { notify, note: note.trim() || null });
      onDone(`Timetable published.${res.notified ? ` ${res.notified} teacher, student and parent account${res.notified === 1 ? '' : 's'} notified.` : ''}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t.status === 'published' ? 'Publish the changes?' : 'Publish this timetable?'}
      description="Teachers, students and parents of the classes on it will see it. Every lesson is checked again first."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon={Send} loading={busy} disabled={!d || problems.length > 0} onClick={go}>Publish</Button></>}
    >
      <div className={styles.modal}>
        {error && <Notification type="error">{error}</Notification>}
        {!d ? <p className={styles.small}>Checking the timetable…</p> : problems.length ? (
          <Notification type="error" title={`Fix ${problems.length} problem${problems.length === 1 ? '' : 's'} first`}>
            <ul className={styles.list}>{problems.slice(0, 10).map((p, i) => <li key={i}>{p.message}</li>)}</ul>
          </Notification>
        ) : <Notification type="success"><CheckCircle2 size={14} aria-hidden="true" /> No clashes or invalid lessons.</Notification>}
        {d?.warnings?.length > 0 && (
          <Notification type="warning" title="Worth checking">
            <ul className={styles.list}>{d.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </Notification>
        )}
        <Switch label="Notify teachers, students and parents" hint={d ? `${d.recipients} active account${d.recipients === 1 ? '' : 's'} get an in-app notification.` : undefined} checked={notify} onChange={setNotify} />
        {t.status === 'published' && <Input label="What changed? (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} hint="Included in the notification." />}
      </div>
    </Modal>
  );
}
