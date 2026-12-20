import { Inbox } from 'lucide-react';
import { cx } from '../../utils/cx.js';
import styles from './EmptyState.module.css';

/** Centred icon + title + text + optional actions. `compact` for use inside cards. */
export default function EmptyState({ icon: Icon = Inbox, tone = 'primary', badge, title, children, actions, compact = false, className }) {
  return (
    <div className={cx(styles.empty, compact && styles.compact, className)}>
      <span className={cx(styles.icon, styles[tone])}><Icon size={compact ? 22 : 30} aria-hidden="true" /></span>
      {badge}
      {title && (compact ? <h3 className={styles.title}>{title}</h3> : <h2 className={styles.title}>{title}</h2>)}
      {children && <div className={styles.text}>{children}</div>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
