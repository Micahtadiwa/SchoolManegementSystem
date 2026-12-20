import { cx } from '../../utils/cx.js';
import styles from './Badge.module.css';

/** Small pill. tone: 'neutral' | 'primary' | 'accent' | 'success' | 'error'. `dot` adds a coloured dot. */
export default function Badge({ tone = 'neutral', dot = false, className, children }) {
  return (
    <span className={cx(styles.badge, styles[tone], dot && styles.dot, className)}>{children}</span>
  );
}
