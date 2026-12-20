import { NavLink } from 'react-router';
import { ChevronsLeft, ChevronsRight, LogOut, X } from 'lucide-react';
import { getIcon } from '../../utils/icons.js';
import { cx } from '../../utils/cx.js';
import styles from './Sidebar.module.css';

/**
 * Left navigation. The layout passes the menu (built from a shared module list
 * and filtered by role) and the brand, so the school app and the platform
 * console each have their own.
 * Desktop: can collapse to icons. Phone: slides in from the left (`mobileOpen`).
 */
export default function Sidebar({ brand, menu, homePath = '/', onLogout, variant, collapsed, onToggleCollapse, mobileOpen, onCloseMobile, isMobile }) {
  const isCollapsed = collapsed && !isMobile;

  return (
    <aside
      id="app-sidebar"
      className={cx(styles.sidebar, variant && styles[variant], isCollapsed && styles.collapsed, mobileOpen && styles.open)}
      aria-label="Main menu"
    >
      <div className={styles.brand}>
        {brand.logo}
        <div className={styles.brandText}>
          <span className={styles.schoolName}>{brand.name}</span>
          <span className={styles.product}>{brand.product}</span>
        </div>
        {isMobile && (
          <button type="button" className={styles.iconButton} onClick={onCloseMobile} aria-label="Close menu">
            <X size={20} />
          </button>
        )}
      </div>

      <nav className={styles.nav}>
        {menu.map(({ section, modules }) => (
          <div key={section.key} className={styles.group}>
            <p className={styles.groupLabel}>{section.name}</p>
            <ul className={styles.list}>
              {modules.map((mod) => {
                const Icon = getIcon(mod.icon);
                return (
                  <li key={mod.key}>
                    <NavLink
                      to={mod.path}
                      end={mod.path === homePath}
                      className={({ isActive }) => cx(styles.link, isActive && styles.active)}
                      onClick={isMobile ? onCloseMobile : undefined}
                      title={isCollapsed ? mod.name : undefined}
                    >
                      <Icon size={18} className={styles.linkIcon} aria-hidden="true" />
                      <span className={styles.linkLabel}>{mod.name}</span>
                      {mod.comingSoon && <span className={styles.soon} aria-label="coming soon" />}
                      {mod.badge > 0 && <span className={styles.badge} aria-label={`${mod.badge} unread`}>{mod.badge > 99 ? '99+' : mod.badge}</span>}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={styles.footer}>
        <button type="button" className={cx(styles.link, styles.logout)} onClick={onLogout} title={isCollapsed ? 'Log out' : undefined}>
          <LogOut size={18} className={styles.linkIcon} aria-hidden="true" />
          <span className={styles.linkLabel}>Log out</span>
        </button>
        {!isMobile && (
          <button
            type="button"
            className={cx(styles.link, styles.collapseButton)}
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={isCollapsed ? 'Expand sidebar' : undefined}
          >
            {collapsed ? <ChevronsRight size={18} className={styles.linkIcon} /> : <ChevronsLeft size={18} className={styles.linkIcon} />}
            <span className={styles.linkLabel}>Collapse</span>
          </button>
        )}
      </div>
    </aside>
  );
}
