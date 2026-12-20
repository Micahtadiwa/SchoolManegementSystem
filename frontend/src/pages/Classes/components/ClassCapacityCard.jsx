import { Users } from 'lucide-react';
import { capacityState } from '@smc/shared';
import { formatNumber } from '../../../utils/format.js';
import { cx } from '../../../utils/cx.js';
import Card from '../../../components/common/Card.jsx';
import styles from './ClassCapacityCard.module.css';

const STATE_TEXT = { none: 'No capacity set', ok: 'Places available', near: 'Nearly full', full: 'Full' };

/** A thin bar showing enrolled / capacity, coloured by how full the class is. */
export function CapacityBar({ enrolled, capacity, compact = false }) {
  const state = capacityState(enrolled, capacity);
  const pct = capacity ? Math.min(100, Math.round((enrolled / capacity) * 100)) : 0;
  return (
    <div className={cx(styles.barWrap, compact && styles.compact)}>
      <div
        className={styles.track}
        role="meter"
        aria-label="Class capacity"
        aria-valuemin={0}
        aria-valuemax={capacity || 0}
        aria-valuenow={enrolled}
        aria-valuetext={capacity ? `${enrolled} of ${capacity} places taken` : `${enrolled} students, no capacity set`}
      >
        <div className={cx(styles.fill, styles[state])} style={{ width: `${pct}%` }} />
      </div>
      <span className={styles.label}>
        <span className={styles.num}>{formatNumber(enrolled)}</span>
        {capacity ? <span className={styles.muted}> / {formatNumber(capacity)}</span> : <span className={styles.muted}> · no limit</span>}
      </span>
    </div>
  );
}

/** Capacity summary for one class: big numbers, the bar and what it means. */
export default function ClassCapacityCard({ enrolled, capacity, title = 'Capacity' }) {
  const state = capacityState(enrolled, capacity);
  const left = capacity ? Math.max(capacity - enrolled, 0) : null;
  return (
    <Card title={title} icon={Users}>
      <div className={styles.card}>
        <div className={styles.figures}>
          <div><span className={styles.big}>{formatNumber(enrolled)}</span><span className={styles.muted}>students</span></div>
          <div><span className={styles.big}>{capacity ? formatNumber(capacity) : '—'}</span><span className={styles.muted}>capacity</span></div>
          <div><span className={cx(styles.big, state === 'full' && styles.fullText)}>{left === null ? '—' : formatNumber(left)}</span><span className={styles.muted}>places left</span></div>
        </div>
        <CapacityBar enrolled={enrolled} capacity={capacity} />
        <p className={cx(styles.state, styles[`${state}Text`])}>{STATE_TEXT[state]}{state === 'full' ? ': new students are refused until the capacity is raised.' : ''}</p>
      </div>
    </Card>
  );
}
