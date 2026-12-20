import { NavLink } from 'react-router';
import { ChartColumn, ClipboardCheck, LayoutGrid } from 'lucide-react';
import { cx } from '../../../utils/cx.js';
import styles from './AttendanceNav.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/attendance', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/attendance/register', label: 'Class register', icon: ClipboardCheck },
  { to: '/attendance/reports', label: 'Reports', icon: ChartColumn },
];

/** Sections of the Attendance module for staff. */
export default function AttendanceNav() {
  return (
    <ScrollableNav navClassName={styles.nav} label="Attendance sections">
      {LINKS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <Icon size={16} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </ScrollableNav>
  );
}
