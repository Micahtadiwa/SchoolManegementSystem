import { Link } from 'react-router';
import { cx } from '../../utils/cx.js';
import styles from './DashboardCard.module.css';

/**
 * Statistic tile: icon, label, large value and a short note.
 * Pass `to` to make the whole card a link. `loading` shows a placeholder bar.
 */
export default function DashboardCard({ icon: Icon, label, value, note, to, loading = false, tone = 'primary' }) {
  const body = (
    <>
      <div className={styles.top}>
        <span className={styles.label}>{label}</span>
        {Icon && <span className={cx(styles.icon, styles[tone])}><Icon size={18} aria-hidden="true" /></span>}
      </div>
      {loading ? (
        <span className={styles.skeleton} aria-label="Loading" />
      ) : (
        <span className={styles.value}>{value}</span>
      )}
      {note && <span className={styles.note}>{note}</span>}
    </>
  );

  return to ? (
    <Link to={to} className={cx(styles.card, styles.link)}>{body}</Link>
  ) : (
    <div className={styles.card}>{body}</div>
  );
}
