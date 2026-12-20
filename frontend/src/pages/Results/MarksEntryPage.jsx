import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ClipboardList, Lock, RotateCcw, Save } from 'lucide-react';
import { MARK_STATE_LABELS, gradeFor, percentOf } from '@smc/shared';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { timeAgo } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import { examOptions, pct, termOptions, useResultsOptions, useUrlFilters, yearOptions } from './useResults.js';
import styles from './Results.module.css';

const STATES = ['scored', 'absent', 'exempt', 'missing'];
const fromRow = (r) => ({ state: r.state, score: r.score == null ? '' : String(r.score), comment: r.comment ?? '' });
const same = (a, b) => a.state === b.state && (a.state !== 'scored' || Number(a.score) === Number(b.score)) && (a.comment || '') === (b.comment || '');

/** Problem with one row, or null. */
function rowError(v, max) {
  if (v.state !== 'scored') return null;
  if (v.score === '') return 'Type a mark, or choose Absent / Exempt / Not entered';
  const n = Number(v.score);
  if (Number.isNaN(n)) return 'Numbers only';
  if (n < 0) return 'Marks can’t be negative';
  if (n > max) return `At most ${max}`;
  if (Math.round(n * 100) !== n * 100) return 'At most 2 decimal places';
  return null;
}

/** Marks entry: year → term → exam → class → paper, then one row per enrolled student. */
export default function MarksEntryPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'exam', 'class', 'paper']);
  const opts = useResultsOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const exam = o?.exams.find((e) => e.id === f.exam);
  const classes = exam ? o.classes.filter((c) => exam.classIds.includes(c.id)) : [];
  const papers = exam && f.class ? exam.papers.filter((p) => p.classIds.includes(f.class)) : [];
  const ready = Boolean(exam && f.class && papers.some((p) => p.id === f.paper));

  const sheet = useAsync(() => (ready ? resultsService.marks(f.paper, f.class) : null), ready ? `${f.paper}|${f.class}` : '');

  const pickers = o && (
    <div className={styles.filters}>
      <Select label="Academic year" value={f.year || o.yearId || ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', exam: '', class: '', paper: '' })} />
      <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, exam: '', class: '', paper: '' })} />
      <Select label="Examination" value={f.exam} placeholder="Choose an examination" options={examOptions(o.exams, f.term)} onChange={(e) => setF({ exam: e.target.value, class: '', paper: '' })} />
      <Select label="Class" value={f.class} placeholder={exam ? 'Choose a class' : 'Choose an examination first'} options={classes.map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => setF({ class: e.target.value, paper: '' })} />
      <Select
        label="Subject / paper"
        value={f.paper}
        placeholder={f.class ? 'Choose a subject' : 'Choose a class first'}
        options={papers.map((p) => ({ value: p.id, label: `${p.subjectName} · P${p.paperNumber} (out of ${p.maxMark})${p.canEnterClassIds.includes(f.class) ? '' : ' · view only'}` }))}
        onChange={(e) => setF({ paper: e.target.value })}
      />
    </div>
  );

  let body;
  if (opts.loading && !o) body = <LoadingSpinner block label="Loading…" />;
  else if (opts.error) body = <Notification type="error" title="Could not load the options">{opts.error.message}</Notification>;
  else if (!o.exams.length) {
    body = (
      <EmptyState icon={ClipboardList} title="No examinations yet">
        Marks are entered against an examination’s papers. {o.canManage ? 'Create one under Examinations, or a quick assessment under Results → Examinations.' : 'An administrator creates examinations and opens them for marks.'}
      </EmptyState>
    );
  } else if (!ready) body = <EmptyState icon={ClipboardList} title="Choose what to mark" compact>Pick the examination, class and subject paper above. Only the classes and subjects you teach are listed.</EmptyState>;
  else if (sheet.loading && !sheet.data) body = <LoadingSpinner block label="Loading the class list…" />;
  else if (sheet.error) body = <Notification type="error" title="The marks sheet could not be loaded">{sheet.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={sheet.reload}>Try again</Button></Notification>;
  else if (sheet.data) body = <MarksSheet key={`${f.paper}|${f.class}`} sheet={sheet.data} />;

  return (
    <ResultsPageFrame title="Marks entry" description="Enter marks for one class and subject paper. Grades are worked out from your school’s grading scale.">
      {pickers}
      {body}
    </ResultsPageFrame>
  );
}

function MarksSheet({ sheet: initial }) {
  const [sheet, setSheet] = useState(initial);
  const [values, setValues] = useState(() => Object.fromEntries(initial.students.map((r) => [r.id, fromRow(r)])));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [serverErrors, setServerErrors] = useState({});
  const inputs = useRef({});
  const max = sheet.paper.maxMark;
  const editable = sheet.editable;

  const original = useMemo(() => Object.fromEntries(sheet.students.map((r) => [r.id, fromRow(r)])), [sheet]);
  const dirty = sheet.students.filter((r) => !same(values[r.id], original[r.id]));
  const errors = Object.fromEntries(sheet.students.map((r) => [r.id, rowError(values[r.id], max)]).filter(([, e]) => e));
  const blocking = dirty.filter((r) => errors[r.id]);

  // Warn before leaving with unsaved marks.
  useEffect(() => {
    if (!dirty.length) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty.length]);

  const set = (id, change) => {
    setValues((v) => ({ ...v, [id]: { ...v[id], ...change } }));
    setMessage(null);
  };
  /** Quick entry: a number = mark, "a" = absent, "x" / "e" = exempt, empty = not entered. */
  const typeScore = (id, text) => {
    const t = text.trim().toLowerCase();
    if (t === 'a' || t === 'ab') return set(id, { state: 'absent', score: '' });
    if (t === 'x' || t === 'e' || t === 'ex') return set(id, { state: 'exempt', score: '' });
    if (t === '') return set(id, { state: 'missing', score: '' });
    return set(id, { state: 'scored', score: text.replace(',', '.') });
  };
  const focusRow = (i) => inputs.current[sheet.students[i]?.id]?.focus();

  const save = async () => {
    if (blocking.length) {
      setMessage({ type: 'error', text: `Fix ${blocking.length} row${blocking.length === 1 ? '' : 's'} first: ${errors[blocking[0].id]} (${blocking[0].name}).` });
      focusRow(sheet.students.indexOf(blocking[0]));
      return;
    }
    setSaving(true);
    setServerErrors({});
    try {
      const entries = dirty.map((r) => {
        const v = values[r.id];
        return { studentId: r.id, state: v.state, score: v.state === 'scored' ? Number(v.score) : null, comment: v.comment.trim() || null };
      });
      const res = await resultsService.saveMarks({ paperId: sheet.paper.id, classId: sheet.class.id, entries });
      setSheet(res.sheet);
      setValues(Object.fromEntries(res.sheet.students.map((r) => [r.id, fromRow(r)])));
      const { created, updated, cleared } = res.saved;
      setMessage({ type: 'success', text: `Saved: ${created} new, ${updated} changed${cleared ? `, ${cleared} cleared` : ''}. ${res.sheet.summary.missing ? `${res.sheet.summary.missing} still not entered.` : 'Every student has a mark or a reason.'}` });
    } catch (err) {
      const paths = err.details?.paths ?? {};
      const entries = dirty;
      const byStudent = {};
      for (const [k, msg] of Object.entries(paths)) {
        const m = /^entries\.(\d+)\./.exec(k);
        if (m && entries[Number(m[1])]) byStudent[entries[Number(m[1])].id] = msg;
      }
      setServerErrors(byStudent);
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const missingNow = sheet.students.filter((r) => values[r.id].state === 'missing').length;
  return (
    <>
      <Card
        title={`${sheet.paper.subject.name} · Paper ${sheet.paper.paperNumber} · ${sheet.class.name}`}
        subtitle={`${sheet.exam.name} (${sheet.exam.term.name}) · out of ${max} marks`}
        actions={<Badge tone={editable ? 'primary' : 'neutral'}>{editable ? 'Open for marks' : sheet.exam.resultsStatusLabel}</Badge>}
        padded={false}
      >
        {!editable && <div style={{ padding: 'var(--space-3) var(--space-4) 0' }}><Notification type="info" title="View only"><Lock size={14} aria-hidden="true" /> {sheet.readOnlyReason}</Notification></div>}
        {!sheet.hasScale && <div style={{ padding: 'var(--space-3) var(--space-4) 0' }}><Notification type="warning">No grading scale is set up for this grade yet, so grades stay empty. Marks and percentages still save.</Notification></div>}
        {editable && <p className={styles.muted} style={{ padding: 'var(--space-3) var(--space-4) 0' }}>Type a mark and press Enter to move down. Type <strong>a</strong> for absent or <strong>x</strong> for exempt. Leaving a box empty keeps the student “Not entered”; it never counts as zero.</p>}
        <div className={styles.sheetWrap}>
          <table className={styles.sheet}>
            <thead>
              <tr><th>Student</th><th>Admission no.</th><th>Status</th><th>Marks (/{max})</th><th>%</th><th>Grade</th><th>Remarks</th></tr>
            </thead>
            <tbody>
              {sheet.students.map((r, i) => {
                const v = values[r.id];
                const isDirty = !same(v, original[r.id]);
                const err = (isDirty && errors[r.id]) || serverErrors[r.id];
                const p = v.state === 'scored' && !errors[r.id] ? percentOf(Number(v.score), max) : null;
                const band = p == null ? null : gradeFor(p, sheet.scale);
                return (
                  <tr key={r.id} data-missing={v.state === 'missing' ? 'true' : undefined} data-dirty={isDirty ? 'true' : undefined}>
                    <td>
                      <span className={styles.cellMain}>
                        <strong>{r.name}</strong>
                        {r.archived && <span className={styles.small}>Left the school</span>}
                        {r.updatedBy && !isDirty && <span className={styles.small}>{r.updatedBy}, {timeAgo(r.updatedAt)}</span>}
                      </span>
                    </td>
                    <td className={styles.num}>{r.admissionNumber}</td>
                    <td>
                      <select
                        className={styles.stateSelect}
                        aria-label={`Status for ${r.name}`}
                        value={v.state}
                        disabled={!editable}
                        onChange={(e) => set(r.id, { state: e.target.value, ...(e.target.value !== 'scored' ? { score: '' } : {}) })}
                      >
                        {STATES.map((s) => <option key={s} value={s}>{MARK_STATE_LABELS[s]}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        ref={(el) => { inputs.current[r.id] = el; }}
                        className={styles.scoreInput}
                        inputMode="decimal"
                        aria-label={`Marks for ${r.name}, out of ${max}`}
                        aria-invalid={err ? 'true' : undefined}
                        disabled={!editable}
                        placeholder={v.state === 'absent' ? 'Absent' : v.state === 'exempt' ? 'Exempt' : '—'}
                        value={v.state === 'scored' ? v.score : ''}
                        onChange={(e) => typeScore(r.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); focusRow(i + 1); }
                          if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(i - 1); }
                        }}
                      />
                      {err && <span className={styles.rowError} role="alert">{err}</span>}
                    </td>
                    <td className={styles.num}>{p != null ? pct(p) : '—'}</td>
                    <td>{band ? <span title={band.remark ?? undefined}>{band.grade}</span> : '—'}</td>
                    <td>
                      <input
                        className={styles.commentInput}
                        aria-label={`Remarks for ${r.name}`}
                        maxLength={255}
                        disabled={!editable}
                        value={v.comment}
                        onChange={(e) => set(r.id, { comment: e.target.value })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {message && (
        <Notification type={message.type} onClose={() => setMessage(null)}>
          {message.type === 'success' && <CheckCircle2 size={14} aria-hidden="true" />} {message.text}
        </Notification>
      )}
      <div className={styles.saveBar}>
        <div className={styles.summaryLine}>
          <span><strong>{sheet.students.length}</strong> students</span>
          <span><strong>{sheet.students.filter((r) => values[r.id].state === 'scored').length}</strong> marked</span>
          <span><strong>{sheet.students.filter((r) => values[r.id].state === 'absent').length}</strong> absent</span>
          <span><strong>{sheet.students.filter((r) => values[r.id].state === 'exempt').length}</strong> exempt</span>
          <span className={missingNow ? styles.missingText : undefined}><strong>{missingNow}</strong> not entered</span>
          <span>Saved average <strong>{pct(sheet.summary.average)}</strong></span>
        </div>
        {editable && (
          <div className={styles.actions}>
            {dirty.length > 0 && <Button variant="ghost" onClick={() => { setValues(original); setMessage(null); setServerErrors({}); }}>Undo changes</Button>}
            <Button variant="primary" icon={Save} loading={saving} loadingText="Saving…" disabled={!dirty.length} onClick={save}>
              {dirty.length ? `Save ${dirty.length} change${dirty.length === 1 ? '' : 's'}` : 'Saved'}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
