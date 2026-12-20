import { cx } from '../../utils/cx.js';
import styles from './LoadingSpinner.module.css';

/** Inline spinner. Pass `label` to show text beside it, or `block` for a centred page loader. */
export default function LoadingSpinner({ size = 18, label, block = false, className }) {
  const spinner = (
    <span
      className={styles.spinner}
      style={{ width: size, height: size }}
      role="status"
      aria-label={label ?? 'Loading'}
    />
  );
  if (!block && !label) return <span className={className}>{spinner}</span>;
  return (
    <div className={cx(block ? styles.block : styles.inline, className)}>
      {spinner}
      {label && <span className={styles.label}>{label}</span>}
    </div>
  );
}
