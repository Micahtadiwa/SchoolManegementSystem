import { Building2, Pencil, Power, UserRound, Users } from 'lucide-react';
import { DEPARTMENT_KIND_LABELS } from '@smc/shared';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './DepartmentCard.module.css';

/**
 * One department: name, kind, head, number of staff and actions.
 * `onView`, `onEdit`, `onToggle` are optional.
 */
export default function DepartmentCard({ department: d, onView, onEdit, onToggle, busy = false }) {
  return (
    <article className={cx(styles.card, !d.isActive && styles.inactive)}>
      <header className={styles.top}>
        <span className={styles.icon}><Building2 size={18} aria-hidden="true" /></span>
        <div className={styles.titles}>
          <h3 className={styles.name}>{d.name}</h3>
          <div className={styles.badges}>
            <Badge tone={d.kind === 'academic' ? 'primary' : 'neutral'}>{DEPARTMENT_KIND_LABELS[d.kind]}</Badge>
            {!d.isActive && <Badge tone="accent">Inactive</Badge>}
          </div>
        </div>
      </header>
      {d.description && <p className={styles.description}>{d.description}</p>}
      <dl className={styles.facts}>
        <div><dt><UserRound size={14} aria-hidden="true" /> Head</dt><dd>{d.head?.name ?? <span className={styles.muted}>Not assigned</span>}</dd></div>
        <div><dt><Users size={14} aria-hidden="true" /> Staff</dt><dd>{d.staffCount}</dd></div>
      </dl>
      {(onView || onEdit || onToggle) && (
        <footer className={styles.actions}>
          {onView && <Button size="sm" onClick={() => onView(d)}>View staff</Button>}
          {onEdit && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onEdit(d)}>Edit</Button>}
          {onToggle && (
            <Button size="sm" variant="ghost" icon={Power} loading={busy} onClick={() => onToggle(d)}>
              {d.isActive ? 'Deactivate' : 'Activate'}
            </Button>
          )}
        </footer>
      )}
    </article>
  );
}
