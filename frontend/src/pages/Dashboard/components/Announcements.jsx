import { Link } from 'react-router';
import { Megaphone, Pin } from 'lucide-react';
import { NOTICE_PRIORITY_TONES } from '@smc/shared';
import { formatShortDate } from '../../../utils/format.js';
import Badge from '../../../components/common/Badge.jsx';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

/** The newest notices sent to this user (pinned first), from Notices & Announcements. */
export default function Announcements({ data, loading, error, onRetry }) {
  const items = data?.items ?? [];
  return (
    <Panel
      title="Notices & announcements"
      subtitle={data?.unread ? `${data.unread} unread` : 'Sent to you'}
      icon={Megaphone}
      moduleKey="notices"
      loading={loading}
      error={error}
      onRetry={onRetry}
    >
      {items.length === 0 ? (
        <p className={styles.muted}>No notices for you right now.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((n) => (
            <li key={n.id} className={styles.notice}>
              <div className={styles.noticeHead}>
                <span className={styles.personName}>
                  {n.pinned && <Pin size={13} className={styles.pin} aria-label="Pinned" />}
                  <Link to={n.to}>{n.title}</Link>
                  {!n.isRead && <span className="sr-only"> (unread)</span>}
                </span>
                <span className={styles.personMeta}>{formatShortDate(n.date)}</span>
              </div>
              <p className={styles.noticeBody}>{n.preview}</p>
              <span className={styles.noticeTags}>
                {!n.isRead && <Badge tone="primary" dot>New</Badge>}
                {n.priority !== 'normal' && <Badge tone={NOTICE_PRIORITY_TONES[n.priority]}>{n.priorityLabel}</Badge>}
                <Badge>{n.category}</Badge>
                <span className={styles.personMeta}>{n.publisher}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
