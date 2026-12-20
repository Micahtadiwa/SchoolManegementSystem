import { useState } from 'react';
import styles from './MonthlyBars.module.css';

const monthLabel = (key) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(new Date(`${key}-01T00:00:00Z`));
const monthLong = (key) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${key}-01T00:00:00Z`));

/**
 * One series of monthly values as thin vertical bars on a single axis.
 * points: [{ month: 'YYYY-MM', value: number }]; `format` turns a value into text.
 * Hover or focus a column for its exact value; the latest month is labelled,
 * and a visually hidden table carries every value for screen readers.
 */
export default function MonthlyBars({ points, format = String, label, empty = 'Nothing yet.' }) {
  const [active, setActive] = useState(null);
  const max = Math.max(...points.map((p) => p.value), 0);
  const last = points.length - 1;

  return (
    <figure className={styles.figure}>
      {max === 0 && <p className={styles.empty}>{empty}</p>}
      <div className={styles.plot} role="presentation" onMouseLeave={() => setActive(null)}>
        {points.map((p, i) => {
          const pct = max > 0 ? (p.value / max) * 100 : 0;
          const show = active === i || (active === null && i === last && p.value > 0);
          return (
            <button
              type="button"
              key={p.month}
              className={styles.col}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={`${monthLong(p.month)}: ${format(p.value)}`}
            >
              {show && (
                <span className={styles.tip}>
                  <strong>{format(p.value)}</strong>
                  {active === i && <span>{monthLong(p.month)}</span>}
                </span>
              )}
              <span className={styles.track}>
                <span
                  className={`${styles.bar} ${active === i ? styles.barActive : ''}`}
                  style={{ height: p.value > 0 ? `max(${pct}%, var(--chart-bar-min-h))` : 0 }}
                />
              </span>
              <span className={styles.axisLabel}>{monthLabel(p.month)}</span>
            </button>
          );
        })}
      </div>
      <table className={styles.srOnly}>
        <caption>{label}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.month}><th scope="row">{monthLong(p.month)}</th><td>{format(p.value)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
