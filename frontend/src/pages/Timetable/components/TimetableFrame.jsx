import { NavLink } from 'react-router';
import { CalendarDays, Clock, DoorOpen, LayoutGrid, PencilRuler, School, UserRound } from 'lucide-react';
import { ROLES } from '@smc/shared';
import { useAuth } from '../../../context/AuthContext.jsx';
import PageHeader from '../../../components/common/PageHeader.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './TimetableFrame.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const ADMIN_LINKS = [
  { to: '/timetable', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/timetable/builder', label: 'Timetable builder', icon: PencilRuler },
  { to: '/timetable/classes', label: 'Class timetables', icon: School },
  { to: '/timetable/teachers', label: 'Teacher timetables', icon: UserRound },
  { to: '/timetable/rooms', label: 'Rooms', icon: DoorOpen },
  { to: '/timetable/periods', label: 'Periods & settings', icon: Clock },
];
const TEACHER_LINKS = [
  { to: '/timetable', label: 'My timetable', icon: UserRound, end: true },
  { to: '/timetable/classes', label: 'Class timetables', icon: School },
];

/** Header and section links shared by the staff Timetable pages. */
export default function TimetableFrame({ title = 'Timetable', description, actions, children }) {
  const { user } = useAuth();
  const links = user?.role === ROLES.ADMIN ? ADMIN_LINKS : user?.role === ROLES.TEACHER ? TEACHER_LINKS : [];
  return (
    <div className={styles.page}>
      <PageHeader
        icon={CalendarDays}
        title={title}
        description={description ?? 'Build the weekly lesson timetable for every class, teacher and room, and publish it to families.'}
        actions={actions && <div className={styles.actions}>{actions}</div>}
      />
      {links.length > 0 && (
        <ScrollableNav navClassName={styles.nav} className="noPrint" label="Timetable sections">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </ScrollableNav>
      )}
      {children}
    </div>
  );
}
