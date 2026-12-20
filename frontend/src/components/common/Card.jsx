import { cx } from '../../utils/cx.js';
import styles from './Card.module.css';

/**
 * Surface panel. Optional header with `title`, `subtitle` and `actions`.
 * `as` renders another element (e.g. "form" or "section"). `padded={false}` for edge-to-edge content.
 */
export default function Card({
  as: Element = 'div',
  title,
  subtitle,
  actions,
  icon: Icon,
  padded = true,
  interactive = false,
  className,
  children,
  ...rest
}) {
  const hasHeader = title || actions;
  return (
    <Element className={cx(styles.card, !padded && styles.flush, interactive && styles.interactive, className)} {...rest}>
      {hasHeader && (
        <header className={styles.header}>
          <div className={styles.heading}>
            {Icon && <span className={styles.icon}><Icon size={17} aria-hidden="true" /></span>}
            <div>
              {title && <h2 className={styles.title}>{title}</h2>}
              {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
            </div>
          </div>
          {actions && <div className={styles.actions}>{actions}</div>}
        </header>
      )}
      <div className={cx(padded && styles.body, !hasHeader && padded && styles.bodyOnly)}>{children}</div>
    </Element>
  );
}
