import { NavLink } from 'react-router';
import { Building2, Contact, GraduationCap, LayoutGrid, Users } from 'lucide-react';
import { cx } from '../../../utils/cx.js';
import styles from './StaffNav.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/teachers', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/teachers/directory', label: 'Staff directory', icon: Users },
  { to: '/teachers/teaching', label: 'Teachers', icon: GraduationCap },
  { to: '/teachers/support', label: 'Support staff', icon: Contact },
  { to: '/teachers/departments', label: 'Departments', icon: Building2 },
];

/** Sections of the Teachers & Staff module. */
export default function StaffNav() {
  return (
    <ScrollableNav navClassName={styles.nav} label="Teachers and staff sections">
      {LINKS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <Icon size={16} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </ScrollableNav>
  );
}
