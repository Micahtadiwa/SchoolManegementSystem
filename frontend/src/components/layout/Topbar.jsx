import { useState } from 'react';
import { Menu, Search } from 'lucide-react';
import NotificationsMenu from './NotificationsMenu.jsx';
import SearchBox from './SearchBox.jsx';
import styles from './Topbar.module.css';

export default function Topbar({ title, searchItems = [], profileMenu, showNotifications, onOpenMenu, menuOpen, isMobile }) {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <header className={styles.topbar}>
      {isMobile && (
        <button
          type="button"
          className={styles.iconButton}
          onClick={onOpenMenu}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="app-sidebar"
        >
          <Menu size={22} />
        </button>
      )}

      <div className={styles.title}>{title}</div>

      <div className={styles.search}>
        <SearchBox items={searchItems} expanded={searchOpen} onCollapse={() => setSearchOpen(false)} />
      </div>

      <div className={styles.actions}>
        <button type="button" className={`${styles.iconButton} ${styles.searchButton}`} onClick={() => setSearchOpen(true)} aria-label="Search">
          <Search size={19} />
        </button>
        {showNotifications && <NotificationsMenu />}
        <span className={styles.divider} aria-hidden="true" />
        {profileMenu}
      </div>
    </header>
  );
}
