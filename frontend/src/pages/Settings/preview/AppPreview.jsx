import { useMemo } from 'react';
import { Bell, CalendarDays, GraduationCap, LayoutDashboard, Megaphone, Search, Wallet } from 'lucide-react';
import { computeThemeVars } from '@smc/shared';
import SchoolLogo from '../../../components/common/SchoolLogo.jsx';
import styles from './AppPreview.module.css';

const MENU = [
  { icon: LayoutDashboard, label: 'Dashboard', active: true },
  { icon: GraduationCap, label: 'Students' },
  { icon: CalendarDays, label: 'Timetable' },
  { icon: Wallet, label: 'Fees' },
  { icon: Megaphone, label: 'Notices' },
];

/**
 * A small working model of the school workspace (sidebar, top bar, cards,
 * buttons) drawn with the appearance being edited. The theme variables are
 * set on this frame only, so the rest of the app keeps its saved look.
 */
export default function AppPreview({ appearance, mode, name, logoUrl }) {
  const vars = useMemo(() => computeThemeVars(appearance, mode), [appearance, mode]);
  return (
    <div className={styles.frame} style={vars} aria-label="Preview of your school workspace">
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <SchoolLogo url={logoUrl} size={26} />
          <span className={styles.name}>{name || 'Your school'}</span>
        </div>
        <ul className={styles.menu}>
          {MENU.map(({ icon: Icon, label, active }) => (
            <li key={label} className={active ? styles.active : undefined}>
              <Icon size={14} aria-hidden="true" />
              {label}
            </li>
          ))}
        </ul>
      </aside>
      <div className={styles.main}>
        <header className={styles.topbar}>
          <span className={styles.title}>Dashboard</span>
          <span className={styles.search}><Search size={12} aria-hidden="true" /> Search</span>
          <Bell size={14} className={styles.muted} aria-hidden="true" />
          <span className={styles.avatar}>A</span>
        </header>
        <div className={styles.content}>
          <p className={styles.eyebrow}>Overview</p>
          <p className={styles.heading}>Good morning, Admin</p>
          <div className={styles.cards}>
            <div className={`${styles.card} ${styles.cardPrimary}`}>
              <span className={styles.cardLabel}>Students</span>
              <span className={styles.cardValue}>1,240</span>
            </div>
            <div className={`${styles.card} ${styles.cardAccent}`}>
              <span className={styles.cardLabel}>Fees collected</span>
              <span className={styles.cardValue}>82%</span>
            </div>
            <div className={styles.card}>
              <span className={styles.cardLabel}>Attendance</span>
              <span className={styles.cardValue}>96%</span>
            </div>
          </div>
          <div className={styles.panel}>
            <div className={styles.panelRow}>
              <span>Term 2 report cards</span>
              <span className={styles.badge}>New</span>
            </div>
            <div className={styles.track}><span /></div>
            <div className={styles.buttons}>
              <span className={styles.btnPrimary}>Save changes</span>
              <span className={styles.btnSecondary}>Cancel</span>
              <span className={styles.link}>View all</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
