import { Link } from 'react-router';
import { CalendarClock, Clock, MapPin } from 'lucide-react';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

// Exam dates are calendar days ("2026-12-21"): read them as UTC so the day never shifts.
const fmt = (opts) => (v) => new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(new Date(`${v}T00:00:00Z`));
const day = fmt({ day: 'numeric' });
const month = fmt({ month: 'short' });
const weekday = fmt({ weekday: 'short' });

export default function UpcomingExams({ data, loading, error, onRetry }) {
  const items = data?.items ?? [];
  return (
    <Panel title="Upcoming examinations" subtitle="Next two weeks" icon={CalendarClock} moduleKey="exams" loading={loading} error={error} onRetry={onRetry}>
      {items.length === 0 ? (
        <p className={styles.muted}>No exam papers scheduled in the next two weeks.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((e) => (
            <li key={e.id} className={styles.examItem}>
              <span className={styles.dateChip}>
                <span className={styles.dateMonth}>{month(e.date)}</span>
                <span className={styles.dateDay}>{day(e.date)}</span>
              </span>
              <div className={styles.examText}>
                <span className={styles.personName}>
                  {e.to ? <Link to={e.to}>{e.subject}</Link> : e.subject}
                  {e.className && <span className={styles.examClass}> · {e.className}</span>}
                </span>
                <span className={styles.examMeta}>
                  <span><Clock size={13} aria-hidden="true" /> {weekday(e.date)}{e.startTime ? ` ${e.startTime}–${e.endTime}` : ''}{e.duration ? ` · ${e.duration}` : ''}</span>
                  {e.venue && <span><MapPin size={13} aria-hidden="true" /> {e.venue}</span>}
                </span>
                <span className={styles.personMeta}>{e.exam}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
