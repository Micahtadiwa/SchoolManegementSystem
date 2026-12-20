import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import Sidebar from '../components/layout/Sidebar.jsx';
import Topbar from '../components/layout/Topbar.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import { useLocalStorage } from '../hooks/useLocalStorage.js';
import { MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery.js';
import { cx } from '../utils/cx.js';
import styles from './DashboardShell.module.css';

/**
 * The signed-in frame shared by the school app and the platform console:
 * sidebar + top bar + the routed page. Each layout passes its own menu, brand,
 * title and profile menu, so the two experiences stay separate.
 *
 * - brand:        { logo: node, name, product }
 * - menu:         [{ section: { key, name }, modules: [{ key, name, path, icon, comingSoon }] }]
 * - homePath:     path whose link is matched exactly ("/" or "/platform")
 * - searchItems:  modules the quick search can jump to
 * - profileMenu:  node shown at the right of the top bar
 * - showNotifications
 * - banner:       optional node shown above every page (e.g. a status warning)
 * - storageKey:   where the collapsed state is remembered
 */
export default function DashboardShell({
  brand,
  menu,
  homePath,
  title,
  searchItems,
  profileMenu,
  showNotifications = false,
  onLogout,
  banner,
  storageKey = 'smc.sidebarCollapsed',
  variant,
  children,
}) {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [collapsed, setCollapsed] = useLocalStorage(storageKey, false);
  const { pathname } = useLocation();
  // The phone menu is open only on the page where it was opened, so any
  // navigation closes it; it is always closed at desktop width.
  const [openedAt, setOpenedAt] = useState(null);
  const mobileOpen = isMobile && openedAt === pathname;
  const setMobileOpen = (open) => setOpenedAt(open ? pathname : null);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpenedAt(null);
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [mobileOpen]);

  return (
    <div className={cx(styles.shell, collapsed && !isMobile && styles.collapsed)}>
      <a href="#main" className={styles.skip}>Skip to content</a>

      <Sidebar
        brand={brand}
        menu={menu}
        homePath={homePath}
        onLogout={onLogout}
        variant={variant}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        isMobile={isMobile}
      />
      {isMobile && mobileOpen && <div className={styles.backdrop} onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <div className={styles.main}>
        <Topbar
          title={title}
          searchItems={searchItems}
          profileMenu={profileMenu}
          showNotifications={showNotifications}
          onOpenMenu={() => setMobileOpen(true)}
          menuOpen={mobileOpen}
          isMobile={isMobile}
        />
        <main id="main" className={styles.content} tabIndex={-1}>
          {banner && <div className={styles.banner}>{banner}</div>}
          <div key={pathname} className={styles.page}>
            {/* Lazy-loaded pages (the platform console) show a spinner while they download. */}
            <Suspense fallback={<LoadingSpinner block label="Loading…" />}>{children ?? <Outlet />}</Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
