import { AlertTriangle } from 'lucide-react';
import Badge from '../../../components/common/Badge.jsx';
import Card from '../../../components/common/Card.jsx';
import { STATE_SHORT, pct, positionText, scoreText } from '../useResults.js';
import styles from '../Results.module.css';

/** One examination of one student: subject marks, %, grade, subject position, then the overall line. */
export default function StudentResultCard({ exam }) {
  return (
    <Card
      title={exam.name}
      subtitle={`${exam.term.name} · ${exam.academicYear.name} · ${exam.className}`}
      actions={
        <span className={styles.badges}>
          {exam.provisional && <Badge tone="accent">Provisional</Badge>}
          {!exam.complete && <Badge tone="error" dot>Incomplete</Badge>}
        </span>
      }
      padded={false}
    >
      <div className={styles.sheetWrap}>
        <table className={styles.sheet}>
          <thead>
            <tr><th>Subject</th><th>Marks</th><th>%</th><th>Grade</th><th>Subject position</th><th>Class average</th></tr>
          </thead>
          <tbody>
            {exam.subjects.map((s) => (
              <tr key={s.id} data-missing={s.state === 'missing' ? 'true' : undefined}>
                <td>{s.name}</td>
                <td className={styles.num}>{s.state === 'scored' ? scoreText(s.score, s.maxMark) : <span className={s.state === 'missing' ? styles.cellMissing : styles.cellState}>{STATE_SHORT[s.state]}</span>}</td>
                <td className={styles.num}>{pct(s.percentage)}</td>
                <td>{s.grade ? <span title={s.remark ?? undefined}>{s.grade}{s.remark ? ` · ${s.remark}` : ''}</span> : '—'}</td>
                <td className={styles.num}>{positionText(s.position, s.positionOf)}</td>
                <td className={styles.num}>{pct(s.classAverage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.summaryLine} style={{ padding: 'var(--space-3) var(--space-4)' }}>
        <span>Average <strong>{pct(exam.average)}</strong></span>
        <span>Grade <strong>{exam.grade ?? '—'}</strong>{exam.remark ? ` (${exam.remark})` : ''}</span>
        <span>Class position <strong>{exam.complete ? positionText(exam.position, exam.positionOf) : 'Not ranked'}</strong></span>
        <span>Class average <strong>{pct(exam.classAverage)}</strong></span>
      </div>
      {!exam.complete && exam.missing.length > 0 && (
        <p className={styles.muted} style={{ padding: '0 var(--space-4) var(--space-3)' }}>
          <AlertTriangle size={14} aria-hidden="true" /> Not ranked because of: {exam.missing.map((m) => `${m.subject} (${STATE_SHORT[m.reason].toLowerCase()})`).join(', ')}.
        </p>
      )}
    </Card>
  );
}
