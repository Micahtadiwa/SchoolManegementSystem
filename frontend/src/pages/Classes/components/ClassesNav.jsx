import { NavLink } from 'react-router';
import { ArrowUpRight, BookOpen, CalendarRange, History, Layers, LayoutGrid, Network, School, UserCog } from 'lucide-react';
import { canManageAcademics } from '@smc/shared';
import { useAuth } from '../../../context/AuthContext.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './ClassesNav.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/classes', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/classes/years', label: 'Academic years', icon: CalendarRange },
  { to: '/classes/grades', label: 'Grades & forms', icon: Layers },
  { to: '/classes/list', label: 'Classes', icon: School },
  { to: '/classes/subjects', label: 'Subjects', icon: BookOpen },
  { to: '/classes/teaching', label: 'Teaching structure', icon: Network, manage: true },
  { to: '/classes/allocations', label: 'Teacher allocations', icon: UserCog },
  { to: '/classes/promotion', label: 'Promotion', icon: ArrowUpRight, end: true, manage: true },
  { to: '/classes/promotion/history', label: 'Promotion history', icon: History, manage: true },
];

/** Sections of the Classes & Subjects module (promotion is for admins only). */
export default function ClassesNav() {
  const { user } = useAuth();
  const manage = canManageAcademics(user?.role);
  return (
    <ScrollableNav navClassName={styles.nav} label="Classes and subjects sections">
      {LINKS.filter((l) => !l.manage || manage).map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <Icon size={16} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </ScrollableNav>
  );
}
