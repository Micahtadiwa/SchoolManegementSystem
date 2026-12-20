import { Link } from 'react-router';
import {
  Activity, Ban, BadgeCheck, CircleX, CreditCard, FilePlus2, Layers, PlayCircle, Receipt, ShieldCheck,
} from 'lucide-react';
import { fullName, timeAgo, formatDateTime } from '../../../utils/format.js';
import styles from './ActivityTimeline.module.css';

const ICONS = {
  'school.registered': FilePlus2,
  'school.approved': BadgeCheck,
  'school.rejected': CircleX,
  'school.suspended': Ban,
  'school.reactivated': PlayCircle,
  'payment.submitted': Receipt,
  'payment.verified': BadgeCheck,
  'payment.rejected': CircleX,
  'subscription.activated': CreditCard,
  'subscription.renewal_requested': CreditCard,
  'plan.created': Layers,
  'plan.updated': Layers,
  'admin.created': ShieldCheck,
  'admin.updated': ShieldCheck,
};

/**
 * Platform audit-log entries as a timeline.
 * entries: [{ id, action, summary, createdAt, admin?, school? }]
 * `showSchool` links each entry to its school (hide it on a school's own page).
 */
export default function ActivityTimeline({ entries, showSchool = true, empty = 'No activity yet.' }) {
  if (!entries?.length) return <p className={styles.empty}>{empty}</p>;
  return (
    <ol className={styles.timeline}>
      {entries.map((e) => {
        const Icon = ICONS[e.action] ?? Activity;
        const who = e.admin ? fullName(e.admin) : e.school ? 'School' : 'System';
        return (
          <li key={e.id} className={styles.item}>
            <span className={styles.icon}><Icon size={15} aria-hidden="true" /></span>
            <div className={styles.text}>
              <span>{e.summary}</span>
              <span className={styles.meta}>
                {who}
                {showSchool && e.school && (
                  <> · <Link to={`/platform/schools/${e.school.id}`}>{e.school.name}</Link></>
                )}
                {' · '}
                <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>{timeAgo(e.createdAt)}</time>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
