import { useState } from 'react';
import { Lock, Save } from 'lucide-react';
import { PAPER_STATUSES, PAPER_STATUS_LABELS, PAPER_TEACHER_STATUSES, STUDENT_DOCUMENT_MAX_BYTES, paperDetailsSchema, paperDocumentSchema, zodErrorPaths } from '@smc/shared';
import { examService } from '../../../services/examService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import DocumentsCard from '../../../components/common/DocumentsCard.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import { PaperStatusBadge } from './ExamStatusBadge.jsx';
import { dayLabel, durationText, slotText } from '../useExamOptions.js';
import styles from './ExamForms.module.css';

const DOC_TYPES = [{ key: 'document', label: 'Paper document' }];

/**
 * A paper's details. Admins and the subject's teachers also see and prepare
 * the confidential parts: title, instructions, documents, Draft / Ready
 * (admins also approve and archive).
 */
export default function PaperDetailsModal({ open, onClose, paper, isAdmin, locked, onChange }) {
  const [form, setForm] = useState({ title: paper.title ?? '', instructions: paper.instructions ?? '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const can = paper.canPrepare && !locked;
  const statusLocked = !isAdmin && !PAPER_TEACHER_STATUSES.includes(paper.status);
  const statuses = statusLocked ? [paper.status] : isAdmin ? PAPER_STATUSES : PAPER_TEACHER_STATUSES;

  async function save() {
    setError(null);
    setSaved(false);
    const parsed = paperDetailsSchema.safeParse(form);
    if (!parsed.success) return setErrors(zodErrorPaths(parsed.error));
    setSaving(true);
    try {
      onChange(await examService.paperDetails(paper.id, parsed.data));
      setErrors({});
      setSaved(true);
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(status) {
    setError(null);
    try {
      onChange(await examService.paperStatus(paper.id, status));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title={`${paper.subject.name} · Paper ${paper.paperNumber}`} description={`${paper.level.name} · ${paper.classes.map((c) => c.name).join(', ')}`}>
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        {saved && <Notification type="success" onClose={() => setSaved(false)}>Details saved.</Notification>}
        <DetailList
          columns={2}
          items={[
            { label: 'Status', value: <PaperStatusBadge status={paper.status} /> },
            { label: 'Maximum marks', value: paper.maxMark },
            { label: 'Duration', value: durationText(paper.durationMinutes) },
            { label: 'Date and time', value: paper.date ? `${dayLabel(paper.date)}, ${slotText(paper)}` : 'Not on the timetable yet' },
            { label: 'Venues', value: paper.sessions.map((s) => s.venue?.name).filter(Boolean).join(', ') },
            { label: 'Invigilators', value: paper.sessions.flatMap((s) => s.invigilators.map((i) => `${i.name}${i.isChief ? ' (chief)' : ''}`)).join(', ') },
          ]}
        />
        {!paper.canSeeConfidential ? (
          <Notification type="info" title="Confidential">
            <Lock size={14} aria-hidden="true" /> The title, instructions and documents of this paper are visible to administrators and the teachers of {paper.subject.name} in these classes only.
          </Notification>
        ) : (
          <>
            {can && (
              <SegmentedControl label="Paper status" value={paper.status} onChange={setStatus} options={statuses.map((s) => ({ value: s, label: PAPER_STATUS_LABELS[s] }))} />
            )}
            {statusLocked && <p className={styles.muted}>An administrator has {paper.status === 'approved' ? 'approved' : 'archived'} this paper.</p>}
            <Input label="Paper title" maxLength={150} value={form.title} error={errors.title} disabled={!can} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            <Input
              as="textarea"
              rows={5}
              label="Instructions to candidates"
              maxLength={2000}
              value={form.instructions}
              error={errors.instructions}
              disabled={!can}
              onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
              hint="Never shown to parents or students."
            />
            {can && (
              <div>
                <Button icon={Save} onClick={save} loading={saving} loadingText="Saving…">Save details</Button>
              </div>
            )}
            <DocumentsCard
              title="Paper documents"
              subtitle="Question papers, marking schemes and answer sheets (PDF, JPEG or PNG). Confidential."
              documents={paper.documents.map((d) => ({ ...d, type: 'document' }))}
              canManage={can}
              types={DOC_TYPES}
              maxBytes={STUDENT_DOCUMENT_MAX_BYTES}
              mimeTypes={['application/pdf', 'image/jpeg', 'image/png']}
              schema={paperDocumentSchema}
              upload={async (f) => {
                const next = await examService.addDocument(paper.id, { title: f.title, fileName: f.fileName, file: f.file });
                onChange(next);
                return { ...next.documents[0], type: 'document' };
              }}
              remove={async (d) => onChange(await examService.removeDocument(paper.id, d.id))}
              onChange={() => {}}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
