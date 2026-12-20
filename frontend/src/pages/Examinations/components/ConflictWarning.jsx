import { AlertTriangle, CircleCheck, OctagonX } from 'lucide-react';
import styles from './ConflictWarning.module.css';

const TYPE_LABELS = { class: 'Class', venue: 'Venue', invigilator: 'Invigilator', duration: 'Duration', date: 'Date', capacity: 'Seats' };

/**
 * Clashes (block saving) and warnings (saving allowed) from the API's checks.
 * conflicts / warnings: [{ type, message }] (strings are accepted too).
 */
export default function ConflictWarning({ conflicts = [], warnings = [], checked = false, title }) {
  const norm = (x) => (typeof x === 'string' ? { type: null, message: x } : x);
  if (!conflicts.length && !warnings.length) {
    return checked ? (
      <p className={styles.ok} role="status"><CircleCheck size={16} aria-hidden="true" /> No clashes found.</p>
    ) : null;
  }
  return (
    <div className={styles.wrap} role={conflicts.length ? 'alert' : 'status'}>
      {conflicts.length > 0 && (
        <section className={styles.block} data-kind="conflict">
          <h3 className={styles.heading}><OctagonX size={16} aria-hidden="true" /> {title ?? `${conflicts.length} clash${conflicts.length === 1 ? '' : 'es'} to fix before saving`}</h3>
          <ul className={styles.list}>
            {conflicts.map(norm).map((c) => (
              <li key={c.message}>{c.type && <strong>{TYPE_LABELS[c.type] ?? c.type}: </strong>}{c.message}</li>
            ))}
          </ul>
        </section>
      )}
      {warnings.length > 0 && (
        <section className={styles.block} data-kind="warning">
          <h3 className={styles.heading}><AlertTriangle size={16} aria-hidden="true" /> {warnings.length === 1 ? 'Worth checking' : `${warnings.length} things worth checking`}</h3>
          <ul className={styles.list}>
            {warnings.map(norm).map((c) => (
              <li key={c.message}>{c.type && <strong>{TYPE_LABELS[c.type] ?? c.type}: </strong>}{c.message}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
