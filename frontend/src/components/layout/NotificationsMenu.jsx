import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, CheckCheck } from 'lucide-react';
import { notificationService } from '../../services/notificationService.js';
import { timeAgo } from '../../utils/format.js';
import { cx } from '../../utils/cx.js';
import Dropdown from '../common/Dropdown.jsx';
import styles from './NotificationsMenu.module.css';

const REFRESH_MS = 60000;

/**
 * Bell button with an unread count and the signed-in user's recent
 * notifications (/api/notifications). Refreshes every minute and when opened;
 * opening one marks it read and goes to its page.
 */
export default function NotificationsMenu() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    notificationService.list().then(
      (res) => {
        setItems(res.items);
        setUnread(res.unread);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const markAllRead = () => {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0);
    notificationService.markAllRead().catch(load);
  };

  const open = (n, close) => {
    if (!n.read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      notificationService.markRead(n.id).catch(load);
    }
    if (n.link) {
      close();
      navigate(n.link);
    }
  };

  return (
    <Dropdown
      role="dialog"
      label="Notifications"
      width={340}
      trigger={({ open: isOpen, onClick, ...props }) => (
        <button
          type="button"
          className={styles.bell}
          data-open={isOpen || undefined}
          {...props}
          onClick={(e) => {
            if (!isOpen) load();
            onClick?.(e);
          }}
        >
          <Bell size={19} aria-hidden="true" />
          {unread > 0 && <span className={styles.count}>{unread > 99 ? '99+' : unread}</span>}
          <span className="sr-only">Notifications{unread ? `, ${unread} unread` : ''}</span>
        </button>
      )}
    >
      {({ close }) => (
        <>
          <div className={styles.head}>
            <strong>Notifications</strong>
            <button type="button" className={styles.markRead} onClick={markAllRead} disabled={!unread}>
              <CheckCheck size={15} aria-hidden="true" /> Mark all read
            </button>
          </div>
          {failed && !items.length ? (
            <p className={styles.empty}>Notifications could not be loaded.</p>
          ) : items.length === 0 ? (
            <p className={styles.empty}>You're all caught up.</p>
          ) : (
            <ul className={styles.list}>
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={cx(styles.item, !n.read && styles.unread)} onClick={() => open(n, close)}>
                    <span className={styles.dot} aria-hidden="true" />
                    <span className={styles.text}>
                      <span className={styles.title}>{n.title}</span>
                      {n.body && <span className={styles.body}>{n.body}</span>}
                      <span className={styles.time}>{timeAgo(n.at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Dropdown>
  );
}
