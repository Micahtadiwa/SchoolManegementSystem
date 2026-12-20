import { CalendarCheck } from 'lucide-react';
import { cx } from '../../../utils/cx.js';
import { formatNumber } from '../../../utils/format.js';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

const fmtPct = (n) => (n == null ? '—' : `${n.toFixed(1)}%`);
const SUBTITLES = { school: 'Whole school, this week', own_classes: 'Your classes, this week', family: 'Your family, this week' };

/**
 * Today's attendance as a headline number, plus each school day's rate this
 * week as a single-series bar chart (0–100% baseline, today emphasised, value
 * on hover/focus). Rate = (present + late) ÷ students marked.
 */
export default function AttendanceOverview({ data, loading, error, onRetry }) {
  const today = data?.today;
  const week = data?.week ?? [];
  const anyMarks = week.some((d) => d.total > 0);

  return (
    <Panel title="Attendance overview" subtitle={SUBTITLES[data?.scope] ?? 'This week'} icon={CalendarCheck} moduleKey="attendance" loading={loading} error={error} onRetry={onRetry}>
      {data && (
        <div className={styles.attendance}>
          <div className={styles.attendanceHead}>
            <div>
              <span className={styles.bigStat}>{today ? fmtPct(today.rate) : '—'}</span>
              <span className={styles.bigStatLabel}>{today ? 'present today' : 'No register marked today yet'}</span>
            </div>
            {today && (
              <dl className={styles.breakdown}>
                <div><dt>Present</dt><dd>{formatNumber(today.present)}</dd></div>
                <div><dt>Absent</dt><dd>{formatNumber(today.absent)}</dd></div>
                <div><dt>Late</dt><dd>{formatNumber(today.late)}</dd></div>
                {today.excused > 0 && <div><dt>Excused</dt><dd>{formatNumber(today.excused)}</dd></div>}
              </dl>
            )}
          </div>

          {!anyMarks ? (
            <p className={styles.muted}>No attendance marked this week.</p>
          ) : (
            <>
              <div className={styles.chart} role="group" aria-label="Daily attendance this week">
                <div className={styles.gridline} style={{ bottom: '50%' }} aria-hidden="true"><span>50%</span></div>
                <div className={styles.gridline} style={{ bottom: '100%' }} aria-hidden="true"><span>100%</span></div>
                {week.map((d) => (
                  <div key={d.date} className={styles.barCol}>
                    <div className={styles.barTrack}>
                      {d.rate != null && (
                        <button type="button" className={cx(styles.bar, d.isToday && styles.barToday)} style={{ height: `${d.rate}%` }} aria-label={`${d.day}: ${fmtPct(d.rate)}`}>
                          <span className={styles.tooltip} role="tooltip">{d.day} · {fmtPct(d.rate)} · {formatNumber(d.total)} marked</span>
                        </button>
                      )}
                    </div>
                    <span className={cx(styles.barLabel, d.isToday && styles.barLabelToday)}>{d.isToday ? 'Today' : d.day}</span>
                  </div>
                ))}
              </div>
              <table className="sr-only">
                <caption>Daily attendance rate this week</caption>
                <thead><tr><th scope="col">Day</th><th scope="col">Attendance</th><th scope="col">Marked</th></tr></thead>
                <tbody>{week.map((d) => <tr key={d.date}><td>{d.day}</td><td>{d.rate == null ? 'Not marked' : fmtPct(d.rate)}</td><td>{d.total}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}
