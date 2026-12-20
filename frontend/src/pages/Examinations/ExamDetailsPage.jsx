import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  Archive, ArchiveRestore, Ban, CalendarDays, CalendarPlus, CheckCircle2, CircleAlert, CircleX, Clock, FileText, History,
  Info, Lock, Pencil, Plus, RotateCcw, Send, Trash2, TriangleAlert,
} from 'lucide-react';
import { EXAM_PUBLISHED } from '@smc/shared';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDateTime, timeAgo } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import ConflictWarning from './components/ConflictWarning.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import { ExamStatusBadge, PaperStatusBadge } from './components/ExamStatusBadge.jsx';
import PaperDetailsModal from './components/PaperDetailsModal.jsx';
import PaperForm from './components/PaperForm.jsx';
import PublicationModal from './components/PublicationModal.jsx';
import TimetableEntry from './components/TimetableEntry.jsx';
import TimetableEntryForm from './components/TimetableEntryForm.jsx';
import { dateLabel, dayLabel, durationText, rangeLabel, slotText, useExamOptions, weekdayLabel } from './useExamOptions.js';
import styles from './Examinations.module.css';

const TABS = [
  { key: 'overview', label: 'Overview', icon: Info },
  { key: 'papers', label: 'Papers', icon: FileText },
  { key: 'timetable', label: 'Timetable', icon: CalendarDays },
  { key: 'publication', label: 'Publication', icon: Send },
  { key: 'history', label: 'Change history', icon: History },
];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** /examinations/:id: an examination with its papers, timetable, publication and history. */
export default function ExamDetailsPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'overview';
  const res = useAsync(() => examService.get(id), id);
  const exam = res.data;
  const opts = useExamOptions(exam?.academicYear.id);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null);

  if (res.error && !exam) {
    return (
      <ExamPageFrame nav={false} title="Examination">
        <Notification type="error" title="This examination could not be loaded">
          {res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button>
        </Notification>
        <div><Button to="/examinations/list">Back to examinations</Button></div>
      </ExamPageFrame>
    );
  }
  if (!exam) return <LoadingSpinner block label="Loading examination…" />;

  const admin = exam.canManage;
  const locked = Boolean(exam.archivedAt) || exam.status === 'cancelled' || exam.academicYear.archived;
  const done = (msg, type = 'success') => {
    setModal(null);
    setNotice({ type, msg });
    res.reload();
  };
  const setTab = (t) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('tab', t);
        return n;
      },
      { replace: true },
    );

  const actions = admin && (
    <>
      {!locked && <Button icon={Pencil} to={`/examinations/${exam.id}/edit`}>Edit</Button>}
      {!locked && exam.status === 'draft' && <Button icon={Clock} onClick={() => setModal({ kind: 'submit' })}>Send for approval</Button>}
      {!locked && <Button variant="primary" icon={Send} onClick={() => setTab('publication')}>{EXAM_PUBLISHED.includes(exam.status) ? 'Republish' : 'Publish'}</Button>}
      {!exam.archivedAt && exam.status !== 'cancelled' && <Button variant="ghost" icon={Ban} onClick={() => setModal({ kind: 'cancel' })}>Cancel exam</Button>}
      {exam.archivedAt ? (
        <Button variant="ghost" icon={ArchiveRestore} onClick={() => setModal({ kind: 'restore' })}>Restore</Button>
      ) : (
        <Button variant="ghost" icon={Archive} onClick={() => setModal({ kind: 'archive' })}>Archive</Button>
      )}
    </>
  );
  const modalPaper = modal?.paperId ? exam.papers.find((p) => p.id === modal.paperId) : null;

  return (
    <ExamPageFrame nav={false} title={exam.name} description={`${exam.typeLabel} · ${exam.term.name}, ${exam.academicYear.name} · ${rangeLabel(exam.startDate, exam.endDate)}`} actions={actions}>
      <div className={styles.toolbar}>
        <span className={styles.badges}><ExamStatusBadge exam={exam} /></span>
        <Link to="/examinations/list" className={styles.small}>← All examinations</Link>
      </div>
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.msg}</Notification>}
      {exam.status === 'cancelled' && <Notification type="error" title={`Cancelled${exam.cancelledAt ? ` ${timeAgo(exam.cancelledAt)}` : ''}`}>{exam.cancelReason}</Notification>}
      {exam.archivedAt && <Notification type="info" title="Archived">This record is kept as it was. Restore it to make changes.</Notification>}
      {exam.hasUnpublishedChanges && !locked && (
        <Notification type="warning" title="Changes not published yet">
          Parents and students still see version {exam.lastPublished?.version}. {admin && <Button size="sm" variant="ghost" onClick={() => setTab('publication')}>Review and republish</Button>}
        </Notification>
      )}

      <Tabs tabs={TABS.map((t) => (t.key === 'papers' ? { ...t, badge: exam.papers.length } : t))} value={tab} onChange={setTab} label="Examination sections" idPrefix="exam" />
      <div id={`exam-${tab}-panel`} role="tabpanel" aria-labelledby={`exam-${tab}`}>
        {tab === 'overview' && <Overview exam={exam} />}
        {tab === 'papers' && <Papers exam={exam} admin={admin} locked={locked} ready={Boolean(opts.data)} setModal={setModal} />}
        {tab === 'timetable' && <TimetableTab exam={exam} admin={admin} locked={locked} ready={Boolean(opts.data)} setModal={setModal} />}
        {tab === 'publication' && (
          <Publication
            exam={exam}
            admin={admin}
            onPublished={(r) => done(`Version ${r.version} published${r.notified ? `; ${plural(r.notified, 'parent / student account')} notified` : ''}.`)}
          />
        )}
        {tab === 'history' && <HistoryTab exam={exam} />}
      </div>

      {modal?.kind === 'paper' && opts.data && (
        <PaperForm open onClose={() => setModal(null)} exam={exam} paper={modal.paper} options={opts.data} onSaved={() => done(modal.paper ? 'Paper saved.' : 'Paper added.')} />
      )}
      {modal?.kind === 'details' && modalPaper && (
        <PaperDetailsModal open paper={modalPaper} isAdmin={admin} locked={locked} onClose={() => setModal(null)} onChange={() => res.reload()} />
      )}
      {modal?.kind === 'entry' && opts.data && (
        <TimetableEntryForm
          open
          onClose={() => setModal(null)}
          exam={exam}
          paper={modal.paper}
          options={opts.data}
          onSaved={(p, warnings) =>
            done(
              p.date
                ? `Timetable entry saved.${warnings?.length ? ` Worth checking: ${warnings.map((w) => w.message).join(' ')}` : ''}`
                : 'Removed from the timetable.',
              warnings?.length ? 'warning' : 'success',
            )
          }
        />
      )}
      <ConfirmationModal
        open={modal?.kind === 'removePaper'}
        onClose={() => setModal(null)}
        title="Remove this paper?"
        confirmLabel="Remove"
        busyLabel="Removing…"
        icon={Trash2}
        onConfirm={async () => {
          await examService.removePaper(modal.paper.id);
          done('Paper removed.');
        }}
      >
        <p>{modal?.paper && `${modal.paper.subject.name} Paper ${modal.paper.paperNumber} (${modal.paper.level.name})`} will be removed with its timetable entry and documents.</p>
      </ConfirmationModal>
      <ConfirmationModal
        open={modal?.kind === 'submit'}
        onClose={() => setModal(null)}
        tone="primary"
        title="Send for approval?"
        confirmLabel="Send"
        icon={Clock}
        onConfirm={async () => {
          await examService.submit(exam.id);
          done('Sent for approval.');
        }}
      >
        <p>The examination is marked Pending approval. It stays private until it is published.</p>
      </ConfirmationModal>
      <ReasonModal
        open={modal?.kind === 'cancel'}
        onClose={() => setModal(null)}
        title={`Cancel ${exam.name}?`}
        confirmLabel="Cancel examination"
        description={EXAM_PUBLISHED.includes(exam.status) ? 'Its timetable was published, so parents and students are told it is cancelled.' : 'The examination and its papers are kept, but it can no longer be changed.'}
        onConfirm={async (reason) => {
          const r = await examService.cancel(exam.id, reason);
          done(`Examination cancelled${r.notified ? `; ${plural(r.notified, 'account')} notified` : ''}.`);
        }}
      />
      <ConfirmationModal
        open={modal?.kind === 'archive'}
        onClose={() => setModal(null)}
        tone="primary"
        title="Archive this examination?"
        confirmLabel="Archive"
        icon={Archive}
        onConfirm={async () => {
          await examService.archive(exam.id);
          done('Archived. It is kept in the archive, unchanged.');
        }}
      >
        <p>Archived examinations are read-only and move to the archive. You can restore them later.</p>
      </ConfirmationModal>
      <ConfirmationModal
        open={modal?.kind === 'restore'}
        onClose={() => setModal(null)}
        tone="primary"
        title="Restore this examination?"
        confirmLabel="Restore"
        icon={ArchiveRestore}
        onConfirm={async () => {
          await examService.restore(exam.id);
          done('Restored.');
        }}
      >
        <p>It moves back to the current examinations and can be changed again.</p>
      </ConfirmationModal>
    </ExamPageFrame>
  );
}

function Check({ ok, warn, children }) {
  const Icon = ok ? CheckCircle2 : warn ? TriangleAlert : CircleX;
  return (
    <li>
      <Icon size={16} className={ok ? styles.ok : warn ? styles.warnIcon : styles.bad} aria-label={ok ? 'Done' : warn ? 'Worth checking' : 'To do'} />
      <span>{children}</span>
    </li>
  );
}

function Overview({ exam }) {
  const scheduled = exam.papers.filter((p) => p.date).length;
  const approved = exam.papers.filter((p) => p.status === 'approved').length;
  const published = EXAM_PUBLISHED.includes(exam.status);
  return (
    <div className={styles.details}>
      <Card title="Details" icon={Info}>
        <DetailList
          columns={2}
          items={[
            { label: 'Type', value: exam.typeLabel },
            { label: 'Academic year', value: exam.academicYear.name },
            { label: 'Term', value: exam.term.name },
            { label: 'Dates', value: rangeLabel(exam.startDate, exam.endDate) },
            { label: 'Grades', value: exam.levels.map((l) => l.name).join(', ') },
            { label: 'Classes', value: exam.classes.map((c) => c.name).join(', ') },
            { label: 'Created', value: `${exam.createdBy ? `${exam.createdBy}, ` : ''}${formatDateTime(exam.createdAt)}` },
            { label: 'Last published', value: exam.lastPublished ? `Version ${exam.lastPublished.version}, ${formatDateTime(exam.lastPublished.at)}` : 'Not published' },
            { label: 'Description', value: exam.description, wide: true },
          ]}
        />
      </Card>
      <Card title="Progress" icon={CheckCircle2}>
        <ul className={styles.checklist}>
          <Check ok={exam.papers.length > 0}>{plural(exam.papers.length, 'paper')}</Check>
          <Check ok={exam.papers.length > 0 && scheduled === exam.papers.length}>{scheduled} of {exam.papers.length} on the timetable</Check>
          <Check ok={exam.papers.length > 0 && approved === exam.papers.length} warn>{approved} of {exam.papers.length} approved</Check>
          <Check ok={published && !exam.hasUnpublishedChanges} warn>{published ? (exam.hasUnpublishedChanges ? 'Published, with changes waiting' : 'Published') : 'Not published'}</Check>
        </ul>
      </Card>
    </div>
  );
}

function Papers({ exam, admin, locked, ready, setModal }) {
  const name = (p) => `${p.subject.name} Paper ${p.paperNumber}`;
  return (
    <Card
      title="Papers"
      subtitle="Instructions and documents are confidential: administrators and each subject's teachers only."
      icon={FileText}
      padded={false}
      actions={admin && !locked && <Button size="sm" variant="primary" icon={Plus} onClick={() => setModal({ kind: 'paper' })} disabled={!ready}>Add paper</Button>}
    >
      {exam.papers.length === 0 ? (
        <EmptyState compact icon={FileText} title="No papers yet">{admin ? 'Add a paper for each subject and grade.' : 'An administrator adds the papers.'}</EmptyState>
      ) : (
        <DataTable
          caption="Papers"
          rows={exam.papers}
          columns={[
            {
              key: 'subject',
              header: 'Paper',
              primary: true,
              render: (p) => (
                <span className={styles.paperHead}>
                  <button type="button" className={`${styles.link} ${styles.plain}`} onClick={() => setModal({ kind: 'details', paperId: p.id })}>
                    {p.subject.name} · Paper {p.paperNumber}
                  </button>
                  <span className={styles.small}>
                    {p.canSeeConfidential ? p.title || 'No title' : <span className={styles.confidential}><Lock size={12} aria-hidden="true" /> Confidential</span>}
                    {p.documentCount > 0 && ` · ${plural(p.documentCount, 'document')}`}
                  </span>
                </span>
              ),
            },
            { key: 'level', header: 'Grade', render: (p) => p.level.name },
            { key: 'classes', header: 'Classes', render: (p) => p.classes.map((c) => c.name).join(', ') },
            { key: 'maxMark', header: 'Marks', align: 'right' },
            { key: 'duration', header: 'Duration', render: (p) => durationText(p.durationMinutes) },
            { key: 'when', header: 'Date and time', render: (p) => (p.date ? `${dayLabel(p.date)}, ${slotText(p)}` : <span className={styles.small}>Not scheduled</span>) },
            { key: 'status', header: 'Status', render: (p) => <PaperStatusBadge status={p.status} /> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (p) => (
                <span className={styles.actions}>
                  <Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'details', paperId: p.id })}>{p.canPrepare && !locked ? 'Prepare' : 'View'}</Button>
                  {admin && !locked && (
                    <>
                      <Button size="sm" variant="ghost" iconOnly icon={CalendarPlus} aria-label={`Timetable entry for ${name(p)}`} onClick={() => setModal({ kind: 'entry', paper: p })} disabled={!ready} />
                      <Button size="sm" variant="ghost" iconOnly icon={Pencil} aria-label={`Edit ${name(p)}`} onClick={() => setModal({ kind: 'paper', paper: p })} disabled={!ready} />
                      <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Remove ${name(p)}`} onClick={() => setModal({ kind: 'removePaper', paper: p })} disabled={p.hasMarks} />
                    </>
                  )}
                </span>
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}

function TimetableTab({ exam, admin, locked, ready, setModal }) {
  const scheduled = exam.papers.filter((p) => p.date).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  const unscheduled = exam.papers.filter((p) => !p.date);
  const days = [];
  for (const p of scheduled) {
    const last = days[days.length - 1];
    if (last?.date === p.date) last.items.push(p);
    else days.push({ date: p.date, items: [p] });
  }
  const open = admin && !locked && ready ? (p) => setModal({ kind: 'entry', paper: p }) : undefined;
  return (
    <div className={styles.stack}>
      {unscheduled.length > 0 && (
        <Card title="Not on the timetable yet" icon={CircleAlert}>
          <ul className={styles.list}>
            {unscheduled.map((p) => (
              <li key={p.id} className={styles.row}>
                <span className={styles.rowMain}>
                  <strong>{p.subject.name} · Paper {p.paperNumber}</strong>
                  <span className={styles.small}>{p.level.name} · {p.classes.map((c) => c.name).join(', ')} · {durationText(p.durationMinutes)}</span>
                </span>
                {open && <Button size="sm" icon={CalendarPlus} onClick={() => open(p)}>Add to timetable</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card
        title="Timetable"
        subtitle={open ? 'Select an entry to change its time, venue or invigilators.' : undefined}
        icon={CalendarDays}
        actions={<Button size="sm" variant="ghost" to={`/examinations/timetable?exam=${exam.id}&year=${exam.academicYear.id}`}>Calendar and filters</Button>}
      >
        {days.length === 0 ? (
          <p className={styles.muted}>No papers scheduled yet.</p>
        ) : (
          <div className={styles.stack}>
            {days.map((d) => (
              <section key={d.date} className={styles.stack}>
                <h3 className={styles.muted}>{weekdayLabel(d.date)}, {dateLabel(d.date)}</h3>
                <div className={styles.cards}>
                  {d.items.map((p) => <TimetableEntry key={p.id} entry={p} onOpen={open ? () => open(p) : undefined} />)}
                </div>
              </section>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Publication({ exam, admin, onPublished }) {
  const preview = useAsync(() => examService.publication(exam.id), `${exam.id}-${exam.status}-${exam.hasUnpublishedChanges}-${exam.history[0]?.id ?? ''}`);
  const [confirming, setConfirming] = useState(false);
  const p = preview.data;
  if (preview.error) return <Notification type="error" title="The preview could not be loaded">{preview.error.message}</Notification>;
  if (!p) return <LoadingSpinner block label="Checking the timetable…" />;
  return (
    <div className={styles.stack}>
      <div className={styles.details}>
        <Card
          title="Before publishing"
          subtitle={p.lastPublished ? `Version ${p.lastPublished.version} published ${formatDateTime(p.lastPublished.at)}` : 'Not published yet'}
          icon={CheckCircle2}
          actions={admin && <Button variant="primary" icon={Send} disabled={!p.canPublish} onClick={() => setConfirming(true)}>{p.nextVersion > 1 ? `Publish version ${p.nextVersion}` : 'Publish'}</Button>}
        >
          <div className={styles.stack}>
            <ul className={styles.checklist}>
              {p.blocking.map((b) => <Check key={b} ok={false}>{b}</Check>)}
              {p.warnings.map((w) => <Check key={w} ok={false} warn>{w}</Check>)}
              {!p.blocking.length && !p.warnings.length && <Check ok>Everything is ready.</Check>}
            </ul>
            {!p.canPublish && p.notReadyReason && !p.blocking.includes(p.notReadyReason) && <p className={styles.muted}>{p.notReadyReason}</p>}
            <ConflictWarning conflicts={p.clashes} title={p.clashes.length ? `${plural(p.clashes.length, 'timetable clash')}`.replace('clashs', 'clashes') : undefined} />
          </div>
        </Card>
        <Card title="Who is told" icon={Info}>
          <div className={styles.stack}>
            <p className={styles.muted}>
              {plural(p.recipients, 'parent and student account')} in the exam's classes get an in-app notification. They see the date, time, subject, paper, duration and their class's venue only.
            </p>
            {p.changes && (
              <div>
                <p className={styles.muted}><strong>Changes since version {p.lastPublished.version}:</strong>{p.changes.count === 0 ? ' no papers moved, added or removed.' : ''}</p>
                {p.changes.count > 0 && (
                  <ul className={styles.changes}>
                    {p.changes.added.map((x) => <li key={x}>Added: {x}</li>)}
                    {p.changes.moved.map((x) => <li key={x.paper}>Moved: {x.paper}, now {x.to}</li>)}
                    {p.changes.removed.map((x) => <li key={x}>Removed: {x}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        </Card>
      </div>
      <Card title="Preview: what families will see" icon={CalendarDays} padded={false}>
        <DataTable
          caption="Timetable preview"
          empty="No papers on the timetable yet."
          rows={p.snapshot.entries.map((e) => ({ ...e, id: e.paperId }))}
          columns={[
            { key: 'date', header: 'Date', render: (e) => dayLabel(e.date) },
            { key: 'time', header: 'Time', render: (e) => `${e.startTime}–${e.endTime}` },
            { key: 'subject', header: 'Subject', primary: true, render: (e) => `${e.subject} · Paper ${e.paperNumber}` },
            { key: 'level', header: 'Grade' },
            { key: 'classes', header: 'Classes', render: (e) => e.classes.join(', ') },
            { key: 'venues', header: 'Venue', render: (e) => e.venues.map((v) => v.name).filter(Boolean).join(', ') || '—' },
          ]}
        />
      </Card>
      <Card title="Publication history" icon={History} padded={false}>
        <DataTable
          caption="Publication history"
          empty="Not published yet."
          rows={exam.publications}
          columns={[
            { key: 'version', header: 'Version', render: (v) => `Version ${v.version}` },
            { key: 'at', header: 'Published', render: (v) => formatDateTime(v.at) },
            { key: 'by', header: 'By', render: (v) => v.by ?? '—' },
            { key: 'changes', header: 'Changes', render: (v) => (v.changes ? plural(v.changes.count, 'change') : 'First publication') },
            { key: 'notified', header: 'Notified', align: 'right' },
            { key: 'note', header: 'Note', render: (v) => v.note ?? '—' },
          ]}
        />
      </Card>
      {confirming && (
        <PublicationModal
          open
          preview={p}
          onClose={() => setConfirming(false)}
          onPublish={async (body) => {
            const r = await examService.publish(exam.id, body);
            setConfirming(false);
            onPublished(r);
          }}
        />
      )}
    </div>
  );
}

function HistoryTab({ exam }) {
  return (
    <Card title="Change history" subtitle="Every change to this examination, its papers and its timetable (latest 40)." icon={History}>
      {exam.history.length ? (
        <ul className={styles.list}>
          {exam.history.map((h) => (
            <li key={h.id} className={styles.row}>
              <span className={styles.rowMain}>
                <span>{h.summary}</span>
                <span className={styles.small}>{h.by ?? 'Someone'} · {formatDateTime(h.at)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.muted}>No changes recorded yet.</p>
      )}
    </Card>
  );
}
