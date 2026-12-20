import { NavLink } from 'react-router';
import { BadgePercent, ChartColumn, FileText, HandCoins, LayoutGrid, Layers, ListChecks, Receipt, ScrollText, Settings, Tags, Wallet } from 'lucide-react';
import { ROLES } from '@smc/shared';
import { useAuth } from '../../../context/AuthContext.jsx';
import PageHeader from '../../../components/common/PageHeader.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './FeesFrame.module.css';
import ScrollableNav from '../../../components/common/ScrollableNav.jsx';

const LINKS = [
  { to: '/fees', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/fees/payments/new', label: 'Record payment', icon: HandCoins },
  { to: '/fees/invoices', label: 'Invoices', icon: FileText },
  { to: '/fees/receipts', label: 'Receipts', icon: Receipt },
  { to: '/fees/statements', label: 'Statements', icon: ScrollText },
  { to: '/fees/balances', label: 'Outstanding', icon: ListChecks },
  { to: '/fees/adjustments', label: 'Adjustments', icon: BadgePercent },
  { to: '/fees/reports', label: 'Reports', icon: ChartColumn },
  { to: '/fees/structures', label: 'Fee structures', icon: Layers },
  { to: '/fees/items', label: 'Fee items', icon: Tags },
  { to: '/fees/settings', label: 'Settings', icon: Settings, adminOnly: true },
];

/** Header and section links of the staff Fees pages (admins and bursars). */
export default function FeesFrame({ title = 'Fees & Payments', description, actions, children }) {
  const { user } = useAuth();
  const staff = user?.role === ROLES.ADMIN || user?.role === ROLES.BURSAR;
  const links = LINKS.filter((l) => !l.adminOnly || user?.role === ROLES.ADMIN);
  return (
    <div className={styles.page}>
      <PageHeader
        icon={Wallet}
        title={title}
        description={description ?? 'Invoice student fees, record payments and receipts, and follow up balances. Amounts in different currencies are always kept apart.'}
        actions={actions && <div className={cx(styles.actions, 'noPrint')}>{actions}</div>}
      />
      {staff && (
        <ScrollableNav navClassName={styles.nav} className="noPrint" label="Fees sections">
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
