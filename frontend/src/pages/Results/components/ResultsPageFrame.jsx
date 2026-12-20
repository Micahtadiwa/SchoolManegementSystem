import { NavLink } from 'react-router';
import { BarChart3, ClipboardList, LayoutGrid, LineChart, PencilLine, Ruler } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './ResultsPageFrame.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/results', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/results/marks', label: 'Marks entry', icon: PencilLine },
  { to: '/results/exams', label: 'Examinations', icon: ClipboardList },
  { to: '/results/trends', label: 'Trends', icon: LineChart },
  { to: '/results/grading', label: 'Grading scale', icon: Ruler },
];

/** Header and section links shared by the staff Results pages. */
export default function ResultsPageFrame({ title = 'Results', description, actions, nav = true, children }) {
  return (
    <div className={styles.page}>
      <PageHeader
        icon={BarChart3}
        title={title}
        description={description ?? 'Enter marks, grade them with your school’s scale, review class performance and publish results to families.'}
        actions={actions && <div className={styles.actions}>{actions}</div>}
      />
      {nav && (
        <ScrollableNav navClassName={styles.nav} className="noPrint" label="Results sections">
          {LINKS.map(({ to, label, icon: Icon, end }) => (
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
