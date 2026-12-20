import styles from './PageHeader.module.css';

/** Page title with optional eyebrow, description, icon and actions on the right. */
export default function PageHeader({ eyebrow, title, description, icon: Icon, actions }) {
  return (
    <header className={styles.header}>
      <div className={styles.main}>
        {Icon && <span className={styles.icon}><Icon size={22} aria-hidden="true" /></span>}
        <div className={styles.text}>
          {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
          <h1 className={styles.title}>{title}</h1>
          {description && <p className={styles.description}>{description}</p>}
        </div>
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
