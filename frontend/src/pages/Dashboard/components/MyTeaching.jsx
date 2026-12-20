import { Link } from 'react-router';
import { BookOpen, CalendarRange, ClipboardCheck, GraduationCap, Star } from 'lucide-react';
import Panel from './Panel.jsx';
import styles from './MyTeaching.module.css';

/**
 * A teacher's own assignments this year (from Classes → Teaching structure):
 * class-teacher duties, the classes they teach with their subjects, and
 * quick links to their timetable, registers and marks.
 */
export default function MyTeaching({ data, loading, error, onRetry }) {
  const classes = data?.classes ?? [];
  const duties = data?.classTeacherOf ?? [];
  const subjects = data?.subjects ?? [];
  return (
    <Panel title="My teaching" subtitle="Your classes and subjects this year" icon={BookOpen} loading={loading} error={error} onRetry={onRetry}>
      {classes.length === 0 ? (
        <p className={styles.muted}>You have no classes or subjects assigned this year yet. Your administrator assigns them under Classes → Teaching structure.</p>
      ) : (
        <div className={styles.wrap}>
          <dl className={styles.figures}>
            <div><dt>Classes</dt><dd>{classes.length}</dd></div>
            <div><dt>Subjects</dt><dd>{subjects.length}</dd></div>
            <div><dt>Class teacher of</dt><dd>{duties.length ? duties.map((c) => c.name).join(', ') : '—'}</dd></div>
            {data?.lessonsPerWeek != null && <div><dt>Lessons a week</dt><dd>{data.lessonsPerWeek}</dd></div>}
          </dl>

          <ul className={styles.classes}>
            {classes.map((c) => (
              <li key={c.id} className={styles.classRow}>
                <div className={styles.className}>
                  <Link to={`/classes/${c.id}`}>{c.name}</Link>
                  {c.isClassTeacher && <span className={styles.duty}><Star size={12} aria-hidden="true" /> Class teacher</span>}
                  <span className={styles.meta}>{c.students} student{c.students === 1 ? '' : 's'}</span>
                </div>
                <p className={styles.subjects}>{c.subjects.length ? c.subjects.join(', ') : 'No subjects of yours (class teacher only)'}</p>
              </li>
            ))}
          </ul>

          <nav className={styles.links} aria-label="My teaching">
            <Link to="/timetable"><CalendarRange size={15} aria-hidden="true" /> My timetable</Link>
            <Link to="/attendance/register"><ClipboardCheck size={15} aria-hidden="true" /> Take attendance</Link>
            <Link to="/results/marks"><GraduationCap size={15} aria-hidden="true" /> Enter marks</Link>
          </nav>
        </div>
      )}
    </Panel>
  );
}
