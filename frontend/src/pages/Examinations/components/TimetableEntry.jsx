import { Clock, MapPin, UserCheck, Users } from 'lucide-react';
import { cx } from '../../../utils/cx.js';
import { durationText, slotText } from '../useExamOptions.js';
import styles from './TimetableEntry.module.css';

/**
 * One timetable entry (a paper at a time, with venues and invigilators).
 * compact: for calendar cells. onOpen: makes it a button.
 */
export default function TimetableEntry({ entry, compact = false, showExam = false, onOpen }) {
  const venues = entry.sessions.map((s) => s.venue?.name).filter(Boolean);
  const staff = entry.sessions.flatMap((s) => s.invigilators.map((i) => i.name));
  const Tag = onOpen ? 'button' : 'div';
  return (
    <Tag type={onOpen ? 'button' : undefined} className={cx(styles.entry, compact && styles.compact, onOpen && styles.clickable)} onClick={onOpen} data-cancelled={entry.exam?.status === 'cancelled' || undefined}>
      <span className={styles.time}>{slotText(entry)}</span>
      <strong className={styles.title}>
        {entry.subject.name} P{entry.paperNumber}
        <span className={styles.level}> · {entry.level.name}</span>
      </strong>
      {!compact && (
        <ul className={styles.meta}>
          {showExam && entry.exam && <li>{entry.exam.name}</li>}
          <li><Users size={13} aria-hidden="true" /> {entry.classes.map((c) => c.name).join(', ')}</li>
          <li><MapPin size={13} aria-hidden="true" /> {venues.length ? venues.join(', ') : 'No venue'}</li>
          <li><UserCheck size={13} aria-hidden="true" /> {staff.length ? staff.join(', ') : 'No invigilator'}</li>
          <li><Clock size={13} aria-hidden="true" /> {durationText(entry.durationMinutes)}</li>
        </ul>
      )}
      {compact && venues.length > 0 && <span className={styles.venue}>{venues.join(', ')}</span>}
    </Tag>
  );
}
