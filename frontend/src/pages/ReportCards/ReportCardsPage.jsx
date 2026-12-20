import { useState } from 'react';
import { Award, FileCheck2, RefreshCw, RotateCcw, Send } from 'lucide-react';
import { REPORT_CARD_VIEW_ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { reportCardService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import { pct, positionText, useUrlFilters, yearOptions } from '../Results/useResults.js';
import styles from '../Results/Results.module.css';

/** /report-cards: staff generate, comment and publish; parents and students open their published cards. */
export default function ReportCardsPage() {
  const { user } = useAuth();
  return REPORT_CARD_VIEW_ROLES.includes(user?.role) ? <StaffReportCards /> : <FamilyReportCards />;
}

function StaffReportCards() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class']);
  const opts = useAsync(() => reportCardService.options(f.year || undefined), f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const termId = f.term || year?.terms.find((t) => t.isCurrent)?.id || year?.terms[0]?.id || '';
  const classId = f.class || o?.classes[0]?.id || '';
  const list = useAsync(() => (termId && classId ? reportCardService.list(termId, classId) : null), `${termId}|${classId}`);
  const l = list.data;
  const [selected, setSelected] = useState([]);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const exams = (o?.exams ?? []).filter((e) => e.termId === termId && e.classIds.includes(classId));

  const cards = l?.students.filter((s) => s.card) ?? [];
  const unpublished = cards.filter((s) => !s.card.isPublished);
  const toggle = (id, on) => setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id)));

  return (
    <div className={styles.stack}>
      <PageHeader
        icon={Award}
        title="Report cards"
        description="Report cards are built from published results, with attendance and comments, and printed or saved as PDF."
        actions={l?.canManage && (
          <div className={styles.actions}>
            <Button variant="secondary" icon={RefreshCw} disabled={!exams.length} onClick={() => setModal('generate')}>{cards.length ? 'Regenerate' : 'Generate'}</Button>
            <Button variant="primary" icon={Send} disabled={!unpublished.length} onClick={() => setModal('publish')}>Publish</Button>
          </div>
        )}
      />
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={f.year || o.yearId || ''} options={yearOptions(o.years)} onChange={(e) => { setF({ year: e.target.value, term: '', class: '' }); setSelected([]); }} />
          <Select label="Term" value={termId} options={(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))} onChange={(e) => { setF({ term: e.target.value }); setSelected([]); }} />
          <Select label="Class" value={classId} options={o.classes.map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => { setF({ class: e.target.value }); setSelected([]); }} />
        </div>
      )}
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {opts.loading && !o ? <LoadingSpinner block label="Loading…" /> : opts.error ? <Notification type="error">{opts.error.message}</Notification> : !classId ? (
        <EmptyState icon={Award} title="No classes">Report cards are made per class. {o?.canManage ? 'Create classes under Classes & Subjects.' : 'You can open the classes you teach.'}</EmptyState>
      ) : list.loading && !l ? <LoadingSpinner block label="Loading report cards…" /> : list.error ? (
        <Notification type="error">{list.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={list.reload}>Try again</Button></Notification>
      ) : l && (
        <>
          {!cards.length && (
            <Notification type="info" title="No report cards yet">
              {exams.length
                ? (l.canManage ? 'Choose “Generate” to build them from a published examination of this term.' : 'An administrator generates them from published results.')
                : 'No examination of this term has published results for this class yet. Publish results under Results → Examinations first.'}
            </Notification>
          )}
          <Card padded={false} title={`${l.class.name} · ${l.term.name}`} subtitle={`${cards.length} of ${l.students.length} students have a report card`}>
            <DataTable
              columns={[
                ...(l.canManage ? [{ key: 'pick', header: '', render: (s) => (s.card && !s.card.isPublished ? <Checkbox aria-label={`Select ${s.name}`} checked={selected.includes(s.card.id)} onChange={(e) => toggle(s.card.id, e.target.checked)} /> : null) }] : []),
                { key: 'name', header: 'Student', primary: true, render: (s) => <span className={styles.cellMain}><strong>{s.name}</strong><span className={styles.small}>{s.admissionNumber}</span></span> },
                { key: 'avg', header: 'Average', align: 'right', render: (s) => (s.card ? pct(s.card.average) : '—') },
                { key: 'pos', header: 'Position', align: 'right', render: (s) => (s.card ? positionText(s.card.position, s.card.classSize) : '—') },
                { key: 'comments', header: 'Comments', render: (s) => (s.card ? `${s.card.hasTeacherComment ? 'Teacher ✓' : 'Teacher —'} · ${s.card.hasHeadComment ? 'Head ✓' : 'Head —'}` : '—') },
                {
                  key: 'status', header: 'Status', render: (s) => (!s.card ? <Badge>Not generated</Badge> : (
                    <span className={styles.badges}>
                      <Badge tone={s.card.isPublished ? 'success' : 'neutral'} dot>{s.card.isPublished ? 'Published' : 'Draft'}</Badge>
                      {!s.card.isComplete && <Badge tone="error">Incomplete</Badge>}
                    </span>
                  )),
                },
                { key: 'open', header: '', render: (s) => s.card && <Button size="sm" variant="secondary" to={`/report-cards/${s.card.id}`}>Open</Button> },
              ]}
              rows={l.students}
            />
          </Card>
        </>
      )}
      {modal === 'generate' && <GenerateModal exams={exams} classId={classId} hasCards={cards.length > 0} onClose={() => setModal(null)} onDone={(r) => { setModal(null); setSelected([]); setNotice(`${r.generated} report cards generated${r.incomplete ? `, ${r.incomplete} with missing results` : ''}. Review the comments, then publish.`); list.reload(); }} />}
      {modal === 'publish' && <PublishModal cards={unpublished.filter((s) => !selected.length || selected.includes(s.card.id))} onClose={() => setModal(null)} onDone={(r) => { setModal(null); setSelected([]); setNotice(`${r.published} report cards published.${r.notified ? ` ${r.notified} family accounts notified.` : ''}`); list.reload(); }} />}
    </div>
  );
}

function GenerateModal({ exams, classId, hasCards, onClose, onDone }) {
  const [examId, setExamId] = useState(exams[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await reportCardService.generate(examId, classId));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Generate report cards" description="Marks, grades and positions are copied from the examination’s published results; attendance comes from this term’s register." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!examId} onClick={go}>Generate</Button></>}>
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <Select label="Published examination" value={examId} options={exams.map((e) => ({ value: e.id, label: e.name }))} onChange={(e) => setExamId(e.target.value)} />
        {hasCards && <Notification type="warning">Existing cards of this class and term are rebuilt and go back to draft. Comments are kept.</Notification>}
      </div>
    </Modal>
  );
}

function PublishModal({ cards, onClose, onDone }) {
  const [ack, setAck] = useState(false);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const incomplete = cards.filter((s) => !s.card.isComplete);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await reportCardService.publish({ cardIds: cards.map((s) => s.card.id), acknowledgeIncomplete: ack, notify }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Publish ${cards.length} report card${cards.length === 1 ? '' : 's'}?`} description="Parents and students can then open and print them." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon={FileCheck2} loading={busy} disabled={incomplete.length > 0 && !ack} onClick={go}>Publish</Button></>}>
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        {incomplete.length > 0 && (
          <Notification type="warning" title={`${incomplete.length} with missing results`}>
            {incomplete.slice(0, 6).map((s) => s.name).join(', ')}{incomplete.length > 6 ? ' …' : ''}. Their cards list the missing subjects.
            <Checkbox label="Publish them anyway" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          </Notification>
        )}
        <Switch label="Notify parents and students" checked={notify} onChange={setNotify} />
      </div>
    </Modal>
  );
}

function FamilyReportCards() {
  const { data, error, loading, reload } = useAsync(() => reportCardService.mine());
  return (
    <div className={styles.stack}>
      <PageHeader icon={Award} title="Report cards" description={data?.isStudent ? 'Your published report cards.' : 'Published report cards of your children.'} />
      {loading && !data ? <LoadingSpinner block label="Loading…" /> : error ? (
        <Notification type="error">{error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reload}>Try again</Button></Notification>
      ) : !data.cards.length ? (
        <EmptyState icon={Award} title="No report cards yet">Report cards appear here once the school publishes them. You’ll get a notification.</EmptyState>
      ) : (
        <Card padded={false}>
          <DataTable
            columns={[
              { key: 'student', header: 'Student', primary: true, render: (c) => <strong>{c.student.name}</strong> },
              { key: 'term', header: 'Term', render: (c) => `${c.term}, ${c.academicYear}` },
              { key: 'class', header: 'Class', render: (c) => c.className },
              { key: 'avg', header: 'Average', align: 'right', render: (c) => pct(c.average) },
              { key: 'pos', header: 'Position', align: 'right', render: (c) => positionText(c.position, c.classSize) },
              { key: 'date', header: 'Published', render: (c) => formatDate(c.publishedAt) },
              { key: 'open', header: '', render: (c) => <Button size="sm" variant="secondary" to={`/report-cards/${c.id}`}>Open</Button> },
            ]}
            rows={data.cards}
          />
        </Card>
      )}
    </div>
  );
}
