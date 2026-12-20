import { imageUrl } from '../../../services/brandingService.js';
import SchoolLogo from '../../../components/common/SchoolLogo.jsx';
import { formatDate } from '../../../utils/format.js';
import styles from './PrintSheet.module.css';

/**
 * A printable timetable page: school name and logo, year, term, whose timetable,
 * then its grid (children). On screen it looks like a sheet of paper; the browser's
 * print dialog prints / saves it as PDF (landscape A4).
 */
export default function PrintSheet({ school, timetable, title, subtitle, children, breakAfter = false }) {
  return (
    <section className={styles.sheet} data-break={breakAfter ? 'true' : undefined}>
      <header className={styles.head}>
        {school && <SchoolLogo url={school.logo ? imageUrl(school.logo) : null} size={44} />}
        <div className={styles.headText}>
          <strong className={styles.school}>{school?.name}</strong>
          <span className={styles.meta}>Lesson timetable · {timetable.term.name}, {timetable.academicYear.name}{timetable.status !== 'published' ? ` · ${timetable.statusLabel.toUpperCase()}` : ''}</span>
        </div>
        <div className={styles.owner}>
          <strong>{title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>
      </header>
      {children}
      <footer className={styles.foot}>
        <span>{timetable.publishedAt ? `Published ${formatDate(timetable.publishedAt)}` : 'Not published'}</span>
        <span>Printed {formatDate(new Date())}</span>
      </footer>
    </section>
  );
}
