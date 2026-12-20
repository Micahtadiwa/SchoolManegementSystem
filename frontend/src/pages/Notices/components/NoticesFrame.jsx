import { NavLink } from 'react-router';
import { Archive, LayoutGrid, ListChecks, Megaphone, Newspaper, PenSquare } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './NoticesFrame.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/notices', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/notices/board', label: 'Notice board', icon: Newspaper },
  { to: '/notices/manage', label: 'All notices', icon: ListChecks },
  { to: '/notices/archived', label: 'Archived', icon: Archive },
  { to: '/notices/new', label: 'New notice', icon: PenSquare },
];

/**
 * Header of the Notices pages. Publishers (admins and the staff the school
 * allows) get the section links; everyone else sees only the board.
 */
export default function NoticesFrame({ title = 'Notices & Announcements', description, actions, canPublish = false, children }) {
  return (
    <div className={styles.page}>
      <PageHeader
        icon={Megaphone}
        title={title}
        description={description ?? 'School notices and announcements for staff, parents and students.'}
        actions={actions && <div className={cx(styles.actions, 'noPrint')}>{actions}</div>}
      />
      {canPublish && (
        <ScrollableNav navClassName={styles.nav} className="noPrint" label="Notices sections">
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
