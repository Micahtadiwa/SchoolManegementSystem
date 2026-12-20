import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PROMOTION_OUTCOME_LABELS } from '@smc/shared';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import page from '../Classes.module.css';
import { CapacityBar } from './ClassCapacityCard.jsx';

/**
 * Shows the API's dry-run preview (counts, each destination class's new size,
 * every student's outcome and any problems) and saves only after the admin
 * ticks the acknowledgement and confirms.
 */
export default function PromotionConfirmationModal({ preview, onClose, onConfirm }) {
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const open = Boolean(preview);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setAck(false);
    } catch (err) {
      setError(err.details?.problems?.length ? `${err.message} ${err.details.problems.map((p) => `${p.name}: ${p.message}`).join(' · ')}` : err.message);
    } finally {
      setBusy(false);
    }
  }
  const close = () => { if (!busy) { setAck(false); setError(null); onClose(); } };

  const rows = (preview?.rows ?? []).map((r) => ({ ...r, id: r.studentId }));
  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={preview ? `Promote from ${preview.fromYear.name} to ${preview.toYear.name}` : ''}
      description="Check the preview. Nothing has been saved yet."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>Back</Button>
          <Button variant="primary" icon={CheckCircle2} onClick={confirm} loading={busy} loadingText="Saving…" disabled={!preview?.ok || !ack}>
            Confirm {preview?.rows.length ?? 0} student{preview?.rows.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      {preview && (
        <div className={page.stack}>
          {error && <Notification type="error">{error}</Notification>}
          {!preview.ok && (
            <Notification type="error" title={`${preview.problems.length} problem${preview.problems.length === 1 ? '' : 's'} to fix first`}>
              <ul className={page.warnList}>{preview.problems.map((p, i) => <li key={`${p.studentId}:${i}`}><strong>{p.name}</strong>: {p.message}</li>)}</ul>
            </Notification>
          )}
          <div className={page.chips}>
            {Object.entries(preview.counts).filter(([, n]) => n).map(([k, n]) => <Badge key={k} tone={k === 'promoted' ? 'success' : k === 'repeated' ? 'accent' : 'neutral'}>{n} {PROMOTION_OUTCOME_LABELS[k].toLowerCase()}</Badge>)}
          </div>
          {preview.classLoad.length > 0 && (
            <ul className={page.list}>
              {preview.classLoad.map((c) => (
                <li key={c.classId} className={page.row}>
                  <span className={page.rowMain}><strong>{c.name}</strong><span className={page.small}>{c.enrolled} now + {c.incoming} joining</span></span>
                  <CapacityBar enrolled={c.after} capacity={c.capacity} compact />
                </li>
              ))}
            </ul>
          )}
          <DataTable
            caption="Students in this promotion"
            rows={rows}
            columns={[
              { key: 'name', header: 'Student', primary: true, render: (r) => <span className={page.rowMain}><span>{r.name}</span><span className={page.small}>{r.admissionNumber}</span></span> },
              { key: 'from', header: 'From', render: (r) => r.fromClass },
              { key: 'outcome', header: 'Outcome', render: (r) => PROMOTION_OUTCOME_LABELS[r.outcome] },
              { key: 'to', header: 'To', render: (r) => r.toClass ?? '—' },
            ]}
          />
          {preview.ok && (
            <Checkbox
              label={`I understand: ${preview.toYear.name} enrolments will be created, leavers will be archived, and ${preview.fromYear.name} records stay unchanged. A confirmed promotion can't be undone here.`}
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />
          )}
        </div>
      )}
    </Modal>
  );
}
