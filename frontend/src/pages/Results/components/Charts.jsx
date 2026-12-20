import { useState } from 'react';
import { cx } from '../../../utils/cx.js';
import styles from './Charts.module.css';

const fmt = (v) => (v == null ? '—' : `${Number(v).toFixed(1).replace(/\.0$/, '')}%`);

/**
 * One-series line chart of percentages (0–100) over exams, with a crosshair
 * readout on hover / focus and a table view. A single series needs no legend.
 * points: [{ key, label, sub?, value }]
 */
export function LineChart({ points, title, emptyText = 'No published results to compare yet.' }) {
  const [view, setView] = useState('chart');
  const [active, setActive] = useState(null);
  if (!points?.length) return <p className={styles.empty}>{emptyText}</p>;
  const W = 600;
  const H = 200;
  const pad = { l: 36, r: 16, t: 12, b: 28 };
  const n = points.length;
  const x = (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
  const y = (v) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const shown = active == null ? points[n - 1] : points[active];

  return (
    <figure className={styles.figure}>
      <div className={styles.top}>
        <p className={styles.readout} aria-live="polite">
          <strong>{shown.label}</strong>{shown.sub ? ` · ${shown.sub}` : ''}: {fmt(shown.value)}
        </p>
        <button type="button" className={styles.toggle} onClick={() => setView(view === 'chart' ? 'table' : 'chart')}>
          {view === 'chart' ? 'Show table' : 'Show chart'}
        </button>
      </div>
      {view === 'chart' ? (
        <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onMouseLeave={() => setActive(null)}>
          {[0, 25, 50, 75, 100].map((g) => (
            <g key={g}>
              <line className={styles.grid} x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} />
              <text className={styles.axis} x={pad.l - 6} y={y(g) + 4} textAnchor="end">{g}</text>
            </g>
          ))}
          {active != null && <line className={styles.cross} x1={x(active)} x2={x(active)} y1={pad.t} y2={H - pad.b} />}
          <path className={styles.line} d={path} />
          {points.map((p, i) => (
            <g key={p.key}>
              <circle className={cx(styles.dot, active === i && styles.dotActive)} cx={x(i)} cy={y(p.value)} r={active === i ? 6 : 4.5} />
              <text className={styles.axis} x={x(i)} y={H - 8} textAnchor="middle">{p.label.length > 14 ? `${p.label.slice(0, 13)}…` : p.label}</text>
              {/* Hit target wider than the mark. */}
              <rect
                className={styles.hit}
                x={x(i) - Math.max(12, (W - pad.l - pad.r) / (2 * Math.max(1, n - 1)))}
                width={Math.max(24, (W - pad.l - pad.r) / Math.max(1, n - 1))}
                y={pad.t}
                height={H - pad.t - pad.b}
                tabIndex={0}
                aria-label={`${p.label}: ${fmt(p.value)}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            </g>
          ))}
        </svg>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th>Examination</th><th>Average</th></tr></thead>
            <tbody>{points.map((p) => <tr key={p.key}><td>{p.label}{p.sub ? ` (${p.sub})` : ''}</td><td>{fmt(p.value)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </figure>
  );
}

/**
 * Horizontal bars of percentages, one row per item with its label and value
 * always written out (so nothing depends on the bar alone).
 * items: [{ key, label, value, note?, tone? }]
 */
export function BarList({ items, emptyText = 'Nothing to show yet.', max = 100, format = fmt }) {
  if (!items?.length) return <p className={styles.empty}>{emptyText}</p>;
  return (
    <ul className={styles.bars}>
      {items.map((i) => (
        <li key={i.key} title={i.note ? `${i.label}: ${format(i.value)} · ${i.note}` : undefined}>
          <span className={styles.barLabel}>{i.label}</span>
          <span className={styles.track}>
            <span className={styles.fill} data-tone={i.tone} style={{ width: `${i.value == null ? 0 : Math.max(1, Math.min(100, (i.value / max) * 100))}%` }} />
          </span>
          <span className={styles.barValue}>{format(i.value)}</span>
        </li>
      ))}
    </ul>
  );
}
