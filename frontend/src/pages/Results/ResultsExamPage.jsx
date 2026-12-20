import { useState } from 'react';
import { useParams } from 'react-router';
import { BarChart3, CheckCircle2, Download, History, LockOpen, PencilLine, Printer, RotateCcw, Send } from 'lucide-react';
import { RESULTS_STATUS_TONES } from '@smc/shared';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';
import { formatDateTime } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import { STATE_SHORT, pct, positionText, useUrlFilters } from './useResults.js';
import styles from './Results.module.css';

const STEPS = [
  { key: 'draft', label: 'Draft', text: 'Papers being prepared. No marks yet.' },
  { key: 'open', label: 'Open for marks', text: 'Teachers enter marks for their subjects.' },
  { key: 'completed', label: 'Completed', text: 'Marks locked for review by the administrator.' },
  { key: 'published', label: 'Published', text: 'Parents and students can see the results.' },
];

/** One examination's results: workflow, completeness, the class results sheet and the change history. */
export default function ResultsExamPage() {
  const { id } = useParams();
  const [f, setF] = useUrlFilters(['tab', 'class']);
  const tab = f.tab || 'overview';
  const review = useAsync(() => resultsService.review(id), id);
  const r = review.data;

  if (review.loading && !r) return <ResultsPageFrame><LoadingSpinner block label="Loading results…" /></ResultsPageFrame>;
  if (review.error) return <ResultsPageFrame><Notification type="error" title="Results could not be loaded">{review.error.message}</Notification></ResultsPageFrame>;

  return (
    <ResultsPageFrame
      title={r.exam.name}
      description={`${r.exam.typeLabel} · ${r.exam.term.name}, ${r.exam.academicYear.name}`}
      actions={<Badge tone={RESULTS_STATUS_TONES[r.exam.resultsStatus]} dot>{r.exam.resultsStatusLabel}</Badge>}
    >
      <Tabs
        label="Results sections"
        value={tab}
        onChange={(t) => setF({ tab: t === 'overview' ? '' : t })}
        tabs={[
          { key: 'overview', label: 'Overview', icon: CheckCircle2, badge: r.totals.missing || undefined },
          { key: 'analysis', label: 'Results sheet', icon: BarChart3 },
          { key: 'history', label: 'History', icon: History },
        ]}
      />
      {tab === 'overview' && <Overview review={r} reload={review.reload} />}
      {tab === 'analysis' && <Analysis examId={id} classes={r.classes} classId={f.class || r.classes[0]?.classId} onClass={(c) => setF({ class: c })} />}
      {tab === 'history' && (
        <Card title="Results history" subtitle="Who opened, finalised, published and reopened the results, and marks saved">
          {r.history.length ? (
            <ul className={styles.list}>
              {r.history.map((h) => (
                <li key={h.id} className={styles.row}>
                  <span className={styles.cellMain}><span>{h.summary}</span><span className={styles.small}>{h.by ?? 'Someone'} · {formatDateTime(h.at)}</span></span>
                </li>
              ))}
            </ul>
          ) : <p className={styles.muted}>Nothing recorded yet.</p>}
        </Card>
      )}
    </ResultsPageFrame>
  );
}

function Overview({ review: r, reload }) {
  const [action, setAction] = useState(null);
  const [notice, setNotice] = useState(null);
  const status = r.exam.resultsStatus;
  const locked = r.exam.cancelled || r.exam.archived;
  const run = async (body) => {
    const res = await resultsService.setStatus(r.exam.id, body);
    setAction(null);
    setNotice(
      res.status === 'published'
        ? `Results published.${res.notified ? ` ${res.notified} parent and student account${res.notified === 1 ? '' : 's'} notified.` : ''}`
        : res.status === 'completed' ? 'Results finalised. Marks are locked until you reopen them.' : 'Marks entry is open.',
    );
    reload();
  };
  const idx = STEPS.findIndex((s) => s.key === status);

  return (
    <div className={styles.stack}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {locked && <Notification type="warning">This examination is {r.exam.cancelled ? 'cancelled' : 'archived'}, so its results can’t change.</Notification>}
      {!r.hasScale && <Notification type="warning">Some classes have no grading scale for their grade, so grades and pass rates are empty there.</Notification>}

      <Card title="Results workflow" subtitle={STEPS[idx]?.text}>
        <ol className={styles.list}>
          {STEPS.map((s, i) => (
            <li key={s.key} className={styles.row}>
              <span className={styles.badges}>
                <Badge tone={i < idx ? 'success' : i === idx ? RESULTS_STATUS_TONES[s.key] : 'neutral'} dot>{i + 1}. {s.label}</Badge>
                <span className={styles.small}>{s.text}</span>
              </span>
              {i === idx && <strong className={styles.small}>Current</strong>}
            </li>
          ))}
        </ol>
        {r.canManage && !locked && (
          <div className={styles.actions} style={{ marginTop: 'var(--space-3)' }}>
            {status === 'draft' && <Button variant="primary" icon={LockOpen} onClick={() => setAction('open')}>Open for marks</Button>}
            {status === 'open' && <Button variant="primary" icon={CheckCircle2} onClick={() => setAction('complete')}>Finalise results</Button>}
            {status === 'completed' && <Button variant="primary" icon={Send} onClick={() => setAction('publish')}>Publish to families</Button>}
            {(status === 'completed' || status === 'published') && <Button variant="secondary" icon={RotateCcw} onClick={() => setAction('reopen')}>Reopen for corrections</Button>}
          </div>
        )}
        {status === 'published' && r.exam.publishedAt && <p className={styles.muted} style={{ marginTop: 'var(--space-2)' }}>Published {formatDateTime(r.exam.publishedAt)}.</p>}
      </Card>

      <Card title="Marks entered" subtitle={`${r.totals.scored} marks, ${r.totals.absent} absent, ${r.totals.missing} not entered`} padded={false}>
        {r.papers.length ? (
          <DataTable
            columns={[
              { key: 'paper', header: 'Paper', primary: true, render: (p) => <span className={styles.cellMain}><strong>{p.subject} · P{p.paperNumber}</strong><span className={styles.small}>{p.level} · out of {p.maxMark}</span></span> },
              { key: 'class', header: 'Class', render: (p) => p.className },
              { key: 'scored', header: 'Marked', align: 'right', render: (p) => `${p.scored} / ${p.students}` },
              { key: 'absent', header: 'Absent', align: 'right', render: (p) => p.absent },
              { key: 'exempt', header: 'Exempt', align: 'right', render: (p) => p.exempt },
              { key: 'missing', header: 'Not entered', align: 'right', render: (p) => (p.missing ? <span className={styles.missingText}>{p.missing}</span> : <CheckCircle2 size={16} className={styles.up} aria-label="Complete" />) },
              {
                key: 'go', header: '', render: (p) => (
                  <Button size="sm" variant="ghost" icon={PencilLine} to={`/results/marks?year=${r.exam.academicYear.id}&term=${r.exam.term.id}&exam=${r.exam.id}&class=${p.classId}&paper=${p.paperId}`}>
                    {status === 'open' && p.canEnter ? 'Enter marks' : 'View'}
                  </Button>
                ),
              },
            ]}
            rows={r.papers.map((p) => ({ ...p, id: `${p.paperId}-${p.classId}` }))}
          />
        ) : (
          <EmptyState compact icon={PencilLine} title="No papers yet">Add subject papers with their maximum marks in the Examinations module.</EmptyState>
        )}
      </Card>

      <ConfirmationModal open={action === 'open'} onClose={() => setAction(null)} tone="primary" title="Open marks entry?" confirmLabel="Open for marks" onConfirm={() => run({ action: 'open' })}>
        Teachers can then enter marks for the subjects they teach in these classes.
      </ConfirmationModal>
      <ConfirmationModal open={action === 'complete'} onClose={() => setAction(null)} tone="primary" title="Finalise the results?" confirmLabel="Finalise" onConfirm={() => run({ action: 'complete' })}>
        Marks entry closes and the results are ready for your review. {r.totals.missing ? `${r.totals.missing} marks are still not entered.` : 'Every mark is entered.'} You can reopen them later.
      </ConfirmationModal>
      <ReasonModal
        open={action === 'reopen'}
        onClose={() => setAction(null)}
        title="Reopen for corrections?"
        description={status === 'published' ? 'Families stop seeing these results until you publish them again. Report cards already published stay as they are.' : 'Marks entry opens again.'}
        confirmLabel="Reopen"
        variant="primary"
        reasonLabel="Why are you reopening them?"
        onConfirm={(reason) => run({ action: 'reopen', reason })}
      />
      {action === 'publish' && <PublishModal review={r} onClose={() => setAction(null)} onPublish={run} />}
    </div>
  );
}

function PublishModal({ review: r, onClose, onPublish }) {
  const [ack, setAck] = useState(false);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const needsAck = r.totals.missing > 0;
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await onPublish({ action: 'publish', acknowledgeIncomplete: ack, notify });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Publish the results?"
      description="Parents and students of these classes will see the marks, grades and positions. Teachers can no longer change them unless you reopen."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon={Send} loading={busy} disabled={needsAck && !ack} onClick={go}>Publish</Button></>}
    >
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        {needsAck ? (
          <Notification type="warning" title={`${r.totals.missing} marks are not entered`}>
            Students with missing marks show as incomplete and are not ranked.
            <ul>{r.papers.filter((p) => p.missing).slice(0, 8).map((p) => <li key={`${p.paperId}-${p.classId}`}>{p.subject} P{p.paperNumber}, {p.className}: {p.missing}</li>)}</ul>
            <Checkbox label="Publish anyway, with these students marked incomplete" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          </Notification>
        ) : <Notification type="success">Every mark is entered.</Notification>}
        <Switch label="Notify parents and students" hint={`${r.recipients} active account${r.recipients === 1 ? '' : 's'} get an in-app notification.`} checked={notify} onChange={setNotify} />
      </div>
    </Modal>
  );
}

/** Class results sheet: every student's subject percentages, average, grade and position. */
function Analysis({ examId, classes, classId, onClass }) {
  const a = useAsync(() => (classId ? resultsService.analysis(examId, classId) : null), `${examId}|${classId}`);
  const c = a.data?.classes?.[0];
  const exportCsv = () => {
    const cols = [
      { header: 'Position', value: (s) => s.position ?? '' },
      { header: 'Student', value: (s) => s.student.name },
      { header: 'Admission no.', value: (s) => s.student.admissionNumber },
      ...c.subjects.map((sub, i) => ({ header: `${sub.name} %`, value: (s) => (s.subjects[i].state === 'scored' ? s.subjects[i].percentage : STATE_SHORT[s.subjects[i].state]) })),
      { header: 'Average %', value: (s) => s.average ?? '' },
      { header: 'Grade', value: (s) => s.grade ?? '' },
      { header: 'Complete', value: (s) => (s.complete ? 'Yes' : 'No') },
    ];
    downloadCsv(`results-${c.className}.csv`, cols, c.students);
  };
  if (!classes.length) return <EmptyState icon={BarChart3} title="No classes">This examination has no classes you can open.</EmptyState>;
  const sorted = c ? [...c.students].sort((x, y) => (x.position ?? 1e9) - (y.position ?? 1e9) || x.student.name.localeCompare(y.student.name)) : [];
  return (
    <div className={styles.stack}>
      <div className={`${styles.filters} noPrint`}>
        <Select label="Class" value={classId} options={classes.map((x) => ({ value: x.classId, label: x.className }))} onChange={(e) => onClass(e.target.value)} />
        {c && <Button variant="secondary" icon={Download} onClick={exportCsv}>CSV</Button>}
        {c && <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button>}
      </div>
      {a.loading && !c ? <LoadingSpinner block label="Working out the results…" /> : a.error ? <Notification type="error">{a.error.message}</Notification> : c && (
        <>
          {a.data.provisional && <Notification type="info">Provisional: these results aren’t published yet.</Notification>}
          <div className={styles.stats}>
            <Tile label="Class average" value={pct(c.summary.average)} />
            <Tile label="Highest" value={c.summary.highest ? `${pct(c.summary.highest.average)} · ${c.summary.highest.name}` : '—'} />
            <Tile label="Lowest" value={c.summary.lowest ? `${pct(c.summary.lowest.average)} · ${c.summary.lowest.name}` : '—'} />
            <Tile label="Pass rate" value={pct(c.summary.passRate)} />
            <Tile label="Complete" value={`${c.summary.complete} of ${c.summary.students}`} />
          </div>
          <Card title={`${c.className} results sheet`} subtitle="Percentages per subject. Positions use competition ranking (equal averages share a place); students with missing or absent subjects aren’t ranked." padded={false}>
            <div className={styles.sheetWrap}>
              <table className={styles.broad}>
                <thead>
                  <tr>
                    <th>Student</th>
                    {c.subjects.map((s) => <th key={s.id} title={`Out of ${s.maxMark}`}>{s.code || s.name}</th>)}
                    <th>Average</th><th>Grade</th><th>Position</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((s) => (
                    <tr key={s.student.id}>
                      <td><Button variant="ghost" size="sm" to={`/results/students/${s.student.id}`}>{s.student.name}</Button></td>
                      {s.subjects.map((x, i) => (
                        <td key={c.subjects[i].id} title={x.state === 'scored' ? `${x.score} / ${x.maxMark}${x.position ? ` · position ${x.position}` : ''}` : undefined}>
                          {x.state === 'scored' ? <>{pct(x.percentage)}{x.grade ? <span className={styles.small}> {x.grade}</span> : null}</> : <span className={x.state === 'missing' ? styles.cellMissing : styles.cellState}>{STATE_SHORT[x.state]}</span>}
                        </td>
                      ))}
                      <td><strong>{pct(s.average)}</strong></td>
                      <td>{s.grade ?? '—'}</td>
                      <td>{s.complete ? positionText(s.position, s.positionOf) : <span className={styles.cellMissing}>Incomplete</span>}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Subject average</td>
                    {c.subjects.map((s) => <td key={s.id}>{pct(s.average)}</td>)}
                    <td>{pct(c.summary.average)}</td><td /><td />
                  </tr>
                  <tr>
                    <td>Pass rate</td>
                    {c.subjects.map((s) => <td key={s.id}>{pct(s.passRate)}</td>)}
                    <td>{pct(c.summary.passRate)}</td><td /><td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Tile({ label, value }) {
  return (
    <Card>
      <span className={styles.small}>{label}</span>
      <div className={styles.num} style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--weight-semibold)' }}>{value}</div>
    </Card>
  );
}
