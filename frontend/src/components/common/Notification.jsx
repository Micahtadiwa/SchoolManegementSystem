import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { cx } from '../../utils/cx.js';
import styles from './Notification.module.css';

const ICONS = { error: CircleAlert, success: CircleCheck, warning: TriangleAlert, info: Info };

/**
 * Inline message banner. type: 'success' | 'error' | 'info' | 'warning'.
 * Pass onClose to show a dismiss button.
 */
export default function Notification({ type = 'info', title, onClose, className, children }) {
  const Icon = ICONS[type] ?? Info;
  return (
    <div className={cx(styles.note, styles[type], className)} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} className={styles.icon} aria-hidden="true" />
      <div className={styles.body}>
        {title && <strong className={styles.title}>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {onClose && (
        <button type="button" className={styles.close} onClick={onClose} aria-label="Dismiss">
          <X size={16} />
        </button>
      )}
    </div>
  );
}
