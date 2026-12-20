import { Activity, CalendarRange, ClipboardCheck, FilePenLine, Megaphone, UserPlus, Users, Wallet } from 'lucide-react';
import { timeAgo } from '../../../utils/format.js';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

const TYPE_ICONS = {
  payment: Wallet,
  attendance: ClipboardCheck,
  student: UserPlus,
  exam: FilePenLine,
  notice: Megaphone,
  staff: Users,
  timetable: CalendarRange,
};

export default function RecentActivities({ data, loading, error, onRetry }) {
  const items = data?.items ?? [];
  return (
    <Panel title="Recent activity" subtitle="Latest changes across the school" icon={Activity} loading={loading} error={error} onRetry={onRetry}>
      {items.length === 0 ? (
        <p className={styles.muted}>No activity yet.</p>
      ) : (
        <ol className={styles.timeline}>
          {items.map((a) => {
            const Icon = TYPE_ICONS[a.type] ?? Activity;
            return (
              <li key={a.id} className={styles.timelineItem}>
                <span className={styles.timelineIcon}><Icon size={15} aria-hidden="true" /></span>
                <div className={styles.timelineText}>
                  <span>{a.text}</span>
                  <span className={styles.personMeta}>{a.actor} · {timeAgo(a.at)}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
