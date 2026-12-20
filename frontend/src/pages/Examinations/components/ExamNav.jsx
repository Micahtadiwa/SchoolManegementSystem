import { NavLink } from 'react-router';
import { Archive, CalendarDays, LayoutGrid, ListChecks, MapPin, UserCheck } from 'lucide-react';
import { cx } from '../../../utils/cx.js';
import styles from './ExamNav.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/examinations', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/examinations/list', label: 'Examinations', icon: ListChecks },
  { to: '/examinations/timetable', label: 'Timetable', icon: CalendarDays },
  { to: '/examinations/venues', label: 'Venues', icon: MapPin },
  { to: '/examinations/invigilators', label: 'Invigilators', icon: UserCheck },
  { to: '/examinations/archive', label: 'Archive', icon: Archive },
];

/** Sections of the Examinations module for staff. */
export default function ExamNav() {
  return (
    <ScrollableNav navClassName={styles.nav} label="Examination sections">
      {LINKS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <Icon size={16} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </ScrollableNav>
  );
}
