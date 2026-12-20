import { useState } from 'react';
import { useParams } from 'react-router';
import { AlertTriangle, ArrowLeft, EyeOff, MessageSquareText, Printer } from 'lucide-react';
import { reportCardService } from '../../services/resultsService.js';
import { imageUrl } from '../../services/brandingService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import SchoolLogo from '../../components/common/SchoolLogo.jsx';
import { STATE_SHORT, pct, positionText, scoreText } from '../Results/useResults.js';
import styles from './ReportCard.module.css';

/** A print-ready A4 report card. "Print / Save as PDF" uses the browser's print dialog. */
export default function ReportCardView() {
  const { id } = useParams();
  const { data: card, error, loading, reload } = useAsync(() => reportCardService.get(id), id);
  const [editing, setEditing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);

  if (loading && !card) return <LoadingSpinner block label="Loading the report card…" />;
  if (error) return <Notification type="error" title="The report card could not be loaded">{error.message}</Notification>;
  const b = card.branding;
  const canComment = card.canEditTeacherComment || card.canEditHeadComment;

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <Button variant="ghost" icon={ArrowLeft} to={card.family ? '/report-cards' : `/report-cards?class=${card.class.id}&term=${card.term.id}`}>Report cards</Button>
        <div className={styles.toolbarActions}>
          {canComment && <Button variant="secondary" icon={MessageSquareText} onClick={() => setEditing(true)}>Comments</Button>}
          {card.canManage && card.isPublished && <Button variant="secondary" icon={EyeOff} onClick={() => setUnpublishing(true)}>Unpublish</Button>}
          <Button variant="primary" icon={Printer} onClick={() => window.print()}>Print / Save as PDF</Button>
        </div>
      </div>
      {!card.family && !card.isPublished && <Notification type="info" className={styles.screenOnly}>Draft: families can’t see this report card until it is published.</Notification>}

      <article className={styles.paper} style={{ '--doc-primary': b.colors.primary, '--doc-on-primary': b.colors.onPrimary }}>
        <header className={styles.head}>
          {b.showLogo && <SchoolLogo url={b.logo ? imageUrl(b.logo) : null} size={64} />}
          <div className={styles.headText}>
            <h1 className={styles.school}>{b.schoolName}</h1>
            {b.motto && <p className={styles.motto}>{b.motto}</p>}
            {b.contacts && <p className={styles.contacts}>{[b.contacts.address, b.contacts.phone, b.contacts.email, b.contacts.website].filter(Boolean).join(' · ')}</p>}
          </div>
        </header>
        <div className={styles.band}>{b.title || 'Report card'} · {card.term.name}, {card.academicYear.name}</div>

        <dl className={styles.facts}>
          <div><dt>Student</dt><dd>{card.student.name}</dd></div>
          <div><dt>Admission no.</dt><dd>{card.student.admissionNumber}</dd></div>
          <div><dt>Class</dt><dd>{card.class.name}</dd></div>
          <div><dt>Class teacher</dt><dd>{card.class.classTeacher ?? '—'}</dd></div>
          <div><dt>Examination</dt><dd>{card.exam?.name ?? '—'}</dd></div>
          <div><dt>Attendance</dt><dd>{card.daysPresent == null ? 'Not recorded' : `${card.daysPresent} days present, ${card.daysAbsent} absent`}</dd></div>
        </dl>

        {!card.isComplete && (
          <p className={styles.incomplete}>
            <AlertTriangle size={14} aria-hidden="true" /> <strong>Incomplete results:</strong> {card.missing.map((m) => `${m.subject} (${STATE_SHORT[m.reason]?.toLowerCase() ?? m.reason})`).join(', ')}. This student is not ranked in the class.
          </p>
        )}

        <table className={styles.marks}>
          <thead>
            <tr><th>Subject</th><th>Marks</th><th>%</th><th>Grade</th><th>Position</th><th>Class avg.</th><th>Remark</th></tr>
          </thead>
          <tbody>
            {card.lines.map((l) => (
              <tr key={l.subject}>
                <td>{l.subject}</td>
                <td>{l.status === 'scored' ? scoreText(l.score, l.maxMark) : <em className={l.status === 'missing' ? styles.missing : undefined}>{STATE_SHORT[l.status]}</em>}</td>
                <td>{pct(l.percentage)}</td>
                <td><strong>{l.grade ?? '—'}</strong></td>
                <td>{positionText(l.position, l.positionOf)}</td>
                <td>{pct(l.classAverage)}</td>
                <td>{l.remark ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className={styles.summary}>
          <div><span>Average</span><strong>{pct(card.average)}</strong></div>
          <div><span>Overall grade</span><strong>{card.grade?.grade ?? '—'}</strong>{card.grade?.remark && <small>{card.grade.remark}</small>}</div>
          <div><span>Class position</span><strong>{card.isComplete && card.positionText ? card.positionText : 'Not ranked'}</strong></div>
        </div>

        <section className={styles.comments}>
          <div>
            <h2>Class teacher’s comment</h2>
            <p>{card.classTeacherComment || <span className={styles.blank}>&nbsp;</span>}</p>
            <span className={styles.sign}>{card.class.classTeacher ?? 'Class teacher'}</span>
          </div>
          <div>
            <h2>Head’s comment</h2>
            <p>{card.headComment || <span className={styles.blank}>&nbsp;</span>}</p>
            <span className={styles.sign}>{[b.signatory?.name, b.signatory?.title].filter(Boolean).join(', ') || 'Head'}</span>
          </div>
        </section>

        {card.scale.length > 0 && (
          <p className={styles.scale}>Grading: {card.scale.map((s) => `${s.grade} ${s.minScore}–${s.maxScore}%${s.remark ? ` (${s.remark})` : ''}`).join(' · ')}</p>
        )}
        <footer className={styles.foot}>
          <span>{b.footerText}</span>
          <span>{card.isPublished ? `Issued ${formatDate(card.publishedAt)}` : 'Draft'}</span>
        </footer>
      </article>

      {editing && <CommentsModal card={card} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      <ConfirmationModal open={unpublishing} onClose={() => setUnpublishing(false)} tone="danger" title="Unpublish this report card?" confirmLabel="Unpublish" onConfirm={async () => { await reportCardService.unpublish(card.id); setUnpublishing(false); reload(); }}>
        Families stop seeing it until you publish it again.
      </ConfirmationModal>
    </div>
  );
}

function CommentsModal({ card, onClose, onSaved }) {
  const [teacher, setTeacher] = useState(card.classTeacherComment ?? '');
  const [head, setHead] = useState(card.headComment ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await reportCardService.saveComments(card.id, { classTeacherComment: teacher.trim() || null, headComment: card.canEditHeadComment ? head.trim() || null : card.headComment });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Comments for ${card.student.name}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save comments</Button></>}>
      <div className={styles.modalStack}>
        {error && <Notification type="error">{error}</Notification>}
        <Input as="textarea" rows={4} label="Class teacher’s comment" maxLength={1000} value={teacher} disabled={!card.canEditTeacherComment} onChange={(e) => setTeacher(e.target.value)} />
        <Input as="textarea" rows={4} label="Head’s comment" maxLength={1000} value={head} disabled={!card.canEditHeadComment} hint={card.canEditHeadComment ? undefined : 'Written by an administrator.'} onChange={(e) => setHead(e.target.value)} />
      </div>
    </Modal>
  );
}
