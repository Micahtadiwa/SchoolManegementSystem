import { useState } from 'react';
import { ATTENDANCE_STATUS_LABELS } from '@smc/shared';
import { cx } from '../../../utils/cx.js';
import styles from './TrendChart.module.css';

// Bottom to top: who came first, then the absences.
const ORDER = ['present', 'late', 'excused', 'absent'];
const pct = (n, total) => (total ? (n / total) * 100 : 0);
const rateText = (r) => (r == null ? '—' : `${r}%`);

/**
 * Small 100%-stacked bar chart of attendance per period (day or month), with
 * a legend, a hover / focus tooltip per bar and a table view, so nothing
 * depends on colour alone.
 * items: [{ key, label, present, late, excused, absent, total, rate }]
 */
export default function TrendChart({ items, title = 'Attendance trend', emptyText = 'No attendance recorded in this period yet.' }) {
  const [view, setView] = useState('chart');
  const [active, setActive] = useState(null);
  if (!items?.length) return <p className={styles.empty}>{emptyText}</p>;
  const shown = items.find((i) => i.key === active);

  return (
    <figure className={styles.figure}>
      <div className={styles.top}>
        <ul className={styles.legend} aria-label="Legend">
          {ORDER.map((s) => (
            <li key={s}><span className={cx(styles.swatch, styles[s])} aria-hidden="true" />{ATTENDANCE_STATUS_LABELS[s]}</li>
          ))}
        </ul>
        <button type="button" className={styles.toggle} onClick={() => setView(view === 'chart' ? 'table' : 'chart')}>
          {view === 'chart' ? 'Show table' : 'Show chart'}
        </button>
      </div>

      {view === 'chart' ? (
        <>
          <div className={styles.plot} role="list" aria-label={title} onMouseLeave={() => setActive(null)}>
            {items.map((i) => (
              <div
                key={i.key}
                role="listitem"
                tabIndex={0}
                className={cx(styles.col, active === i.key && styles.colActive)}
                aria-label={`${i.label}: ${rateText(i.rate)} attendance, ${ORDER.map((s) => `${i[s]} ${ATTENDANCE_STATUS_LABELS[s].toLowerCase()}`).join(', ')}`}
                onMouseEnter={() => setActive(i.key)}
                onFocus={() => setActive(i.key)}
                onBlur={() => setActive(null)}
              >
                <div className={styles.bar}>
                  {[...ORDER].reverse().map((s) =>
                    i[s] ? <span key={s} className={cx(styles.seg, styles[s])} style={{ height: `${pct(i[s], i.total)}%` }} /> : null,
                  )}
                </div>
                <span className={styles.tick}>{i.short ?? i.label}</span>
              </div>
            ))}
          </div>
          <p className={styles.readout} aria-live="polite">
            {shown ? (
              <>
                <strong>{shown.label}</strong> · {rateText(shown.rate)} attendance ·{' '}
                {ORDER.map((s) => `${ATTENDANCE_STATUS_LABELS[s]} ${shown[s]}`).join(' · ')}
              </>
            ) : (
              'Point at or tab to a bar for its figures.'
            )}
          </p>
        </>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr><th scope="col">Period</th>{ORDER.map((s) => <th key={s} scope="col">{ATTENDANCE_STATUS_LABELS[s]}</th>)}<th scope="col">Rate</th></tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.key}><th scope="row">{i.label}</th>{ORDER.map((s) => <td key={s}>{i[s]}</td>)}<td>{rateText(i.rate)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}
