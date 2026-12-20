import { Link } from 'react-router';
import { CalendarRange, FileText, Users } from 'lucide-react';
import { ExamStatusBadge } from './ExamStatusBadge.jsx';
import { rangeLabel } from '../useExamOptions.js';
import styles from './ExaminationCard.module.css';

const PHASE_LABELS = { upcoming: 'Upcoming', ongoing: 'In progress', completed: 'Finished', cancelled: 'Cancelled' };

/** A compact exam summary linking to its details. */
export default function ExaminationCard({ exam }) {
  return (
    <Link to={`/examinations/${exam.id}`} className={styles.card}>
      <div className={styles.top}>
        <span className={styles.type}>{exam.typeLabel}</span>
        <span className={styles.badges}><ExamStatusBadge exam={exam} /></span>
      </div>
      <strong className={styles.name}>{exam.name}</strong>
      <ul className={styles.meta}>
        <li><CalendarRange size={14} aria-hidden="true" /> {rangeLabel(exam.startDate, exam.endDate)} · {PHASE_LABELS[exam.phase]}</li>
        <li><Users size={14} aria-hidden="true" /> {exam.levels.map((l) => l.name).join(', ') || 'No classes'}</li>
        <li><FileText size={14} aria-hidden="true" /> {exam.papers ?? 0} paper{exam.papers === 1 ? '' : 's'} · {exam.term.name}, {exam.academicYear.name}</li>
      </ul>
    </Link>
  );
}
