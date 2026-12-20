import { useState } from 'react';
import { Plus, Ruler, Save, Trash2 } from 'lucide-react';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import styles from './Results.module.css';

// Starting point only, offered when a scale is empty; the school edits every value.
const EXAMPLE = [
  { grade: 'A', minScore: 75, maxScore: 100, remark: 'Excellent', isPass: true },
  { grade: 'B', minScore: 65, maxScore: 74, remark: 'Very good', isPass: true },
  { grade: 'C', minScore: 50, maxScore: 64, remark: 'Good', isPass: true },
  { grade: 'D', minScore: 40, maxScore: 49, remark: 'Satisfactory', isPass: false },
  { grade: 'E', minScore: 30, maxScore: 39, remark: 'Weak', isPass: false },
  { grade: 'U', minScore: 0, maxScore: 29, remark: 'Ungraded', isPass: false },
];
const toForm = (b) => ({ grade: b.grade, minScore: String(b.minScore), maxScore: String(b.maxScore), points: b.points == null ? '' : String(b.points), remark: b.remark ?? '', isPass: b.isPass });

/** The school's grading scales: one school-wide, optionally one per section that overrides it. */
export default function GradingPage() {
  const g = useAsync(() => resultsService.grading());
  return (
    <ResultsPageFrame title="Grading scale" description="Percentages map to grades with your school’s own scale. Marks of unpublished examinations are regraded when you save.">
      {g.loading && !g.data ? <LoadingSpinner block label="Loading…" /> : g.error ? <Notification type="error">{g.error.message}</Notification> : (
        <>
          <Notification type="info">A section scale (for example Primary only) is used for that section’s classes instead of the school-wide one. Leave a section empty to use the school-wide scale.</Notification>
          {g.data.scales.map((s) => <ScaleCard key={s.phase ?? 'all'} scale={s} canManage={g.data.canManage} onSaved={g.reload} />)}
        </>
      )}
    </ResultsPageFrame>
  );
}

function ScaleCard({ scale, canManage, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const start = () => { setRows((scale.bands.length ? scale.bands : EXAMPLE).map(toForm)); setEditing(true); setErrors({}); setError(null); };
  const set = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const save = async (bands) => {
    setSaving(true);
    setError(null);
    setErrors({});
    try {
      const res = await resultsService.saveGrading({
        phase: scale.phase,
        bands: bands.map((b) => ({ grade: b.grade.trim(), minScore: Number(b.minScore), maxScore: Number(b.maxScore), points: b.points === '' ? null : Number(b.points), remark: b.remark.trim() || null, isPass: b.isPass })),
      });
      setEditing(false);
      setNotice(`Saved.${res.regraded ? ` ${res.regraded} marks regraded.` : ''}`);
      onSaved();
    } catch (err) {
      setErrors(err.details?.paths ?? fieldErrorsFrom(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={scale.label}
      subtitle={scale.bands.length ? `${scale.bands.length} grades` : scale.phase ? 'Not set: uses the school-wide scale' : 'Not set yet: grades stay empty until you add one'}
      actions={canManage && !editing && <Button size="sm" variant="secondary" icon={Ruler} onClick={start}>{scale.bands.length ? 'Edit' : 'Set up'}</Button>}
      padded={!(!editing && scale.bands.length)}
    >
      {notice && !editing && <div style={{ padding: 'var(--space-3) var(--space-4) 0' }}><Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification></div>}
      {!editing ? (
        scale.bands.length > 0 && (
          <DataTable
            columns={[
              { key: 'grade', header: 'Grade', primary: true, render: (b) => <strong>{b.grade}</strong> },
              { key: 'range', header: 'Percentage', render: (b) => `${b.minScore} – ${b.maxScore}%` },
              { key: 'remark', header: 'Description', render: (b) => b.remark ?? '—' },
              { key: 'points', header: 'Points', align: 'right', render: (b) => b.points ?? '—' },
              { key: 'pass', header: 'Result', render: (b) => <Badge tone={b.isPass ? 'success' : 'error'}>{b.isPass ? 'Pass' : 'Fail'}</Badge> },
            ]}
            rows={scale.bands.map((b) => ({ ...b, id: b.grade }))}
          />
        )
      ) : (
        <div className={styles.stack}>
          {error && <Notification type="error">{error}</Notification>}
          <p className={styles.muted}>Start at 0, end at 100, with no gaps or overlaps (e.g. 0–39, 40–49 …). Percentages are rounded to 2 decimals; a value between two bands (e.g. 39.5) takes the lower grade.</p>
          <div className={styles.bandRow} aria-hidden="true">
            {['Grade', 'From %', 'To %', 'Points', 'Description', 'Counts as', ''].map((h) => <span key={h} className={styles.bandHead}>{h}</span>)}
          </div>
          {rows.map((b, i) => (
            <div key={i} className={styles.bandRow}>
              <input className={styles.commentInput} aria-label={`Grade ${i + 1}`} maxLength={5} value={b.grade} onChange={(e) => set(i, 'grade', e.target.value)} aria-invalid={errors[`bands.${i}.grade`] ? 'true' : undefined} />
              <input className={styles.scoreInput} aria-label={`From percentage, grade ${b.grade}`} inputMode="numeric" value={b.minScore} onChange={(e) => set(i, 'minScore', e.target.value)} />
              <input className={styles.scoreInput} aria-label={`To percentage, grade ${b.grade}`} inputMode="numeric" value={b.maxScore} onChange={(e) => set(i, 'maxScore', e.target.value)} />
              <input className={styles.scoreInput} aria-label={`Points, grade ${b.grade}`} inputMode="numeric" value={b.points} onChange={(e) => set(i, 'points', e.target.value)} />
              <input className={styles.commentInput} aria-label={`Description, grade ${b.grade}`} maxLength={100} value={b.remark} onChange={(e) => set(i, 'remark', e.target.value)} />
              <select className={styles.stateSelect} aria-label={`Pass or fail, grade ${b.grade}`} value={b.isPass ? 'pass' : 'fail'} onChange={(e) => set(i, 'isPass', e.target.value === 'pass')}>
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
              </select>
              <Button variant="ghost" size="sm" icon={Trash2} aria-label={`Remove grade ${b.grade}`} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
            </div>
          ))}
          {Object.entries(errors).filter(([k]) => k.startsWith('bands')).slice(0, 4).map(([k, v]) => <span key={k} className={styles.rowError}>{Array.isArray(v) ? v[0] : v}</span>)}
          <div className={styles.actions}>
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setRows([...rows, { grade: '', minScore: '', maxScore: '', points: '', remark: '', isPass: false }])}>Add grade</Button>
          </div>
          <div className={styles.actions}>
            <Button variant="primary" icon={Save} loading={saving} onClick={() => save(rows)}>Save scale</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            {scale.bands.length > 0 && <Button variant="danger" onClick={() => save([])}>{scale.phase ? 'Remove (use school-wide scale)' : 'Remove scale'}</Button>}
          </div>
        </div>
      )}
    </Card>
  );
}
