import { cx } from '../../utils/cx.js';
import styles from './DetailList.module.css';

/**
 * Read-only label / value rows.
 * items: [{ label, value, icon?, wide? }] — empty values show "Not set".
 */
export default function DetailList({ items, columns = 1, className }) {
  return (
    <dl className={cx(styles.list, columns === 2 && styles.two, className)}>
      {items.map(({ label, value, icon: Icon, wide }) => (
        <div key={label} className={cx(styles.row, wide && styles.wide)}>
          <dt>{Icon && <Icon size={15} aria-hidden="true" />}{label}</dt>
          <dd className={value || value === 0 ? undefined : styles.empty}>{value || value === 0 ? value : 'Not set'}</dd>
        </div>
      ))}
    </dl>
  );
}
