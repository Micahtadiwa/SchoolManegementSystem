import { ROLE_LABELS, getMenuForBlockedSchool, getMenuForRole, getModulesForRole } from '@smc/shared';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { useCurrentModule } from '../hooks/useCurrentModule.js';
import SchoolLogo from '../components/common/SchoolLogo.jsx';
import Notification from '../components/common/Notification.jsx';
import ProfileMenu from '../components/layout/ProfileMenu.jsx';
import DashboardShell from './DashboardShell.jsx';
import { useNoticeUnread } from '../pages/Notices/useNotices.js';

/**
 * The SCHOOL management layout: the signed-in user's own school only.
 * Its name and logo, a menu filtered by the user's school role, and — while
 * the school can't be used (pending, suspended, expired) — only the pages
 * that still work, with a banner explaining why.
 */
export default function AppLayout() {
  const { user, school, schoolAccess, logout } = useAuth();
  const { branding } = useSchool();
  const { title } = useCurrentModule();

  const blocked = !schoolAccess.allowed;
  const who = { isGuardian: Boolean(user.isGuardian) };
  // The account's own role (principal, clerk…): menus follow its module limits.
  const accountRole = user.accountRole ?? user.role;
  const baseMenu = blocked ? getMenuForBlockedSchool(accountRole, who) : getMenuForRole(accountRole, who);
  // Unread notices on the sidebar item (refreshed every minute and after reading).
  const unreadNotices = useNoticeUnread(!blocked);
  const menu = unreadNotices
    ? baseMenu.map((g) => ({ ...g, modules: g.modules.map((m) => (m.key === 'notices' ? { ...m, badge: unreadNotices } : m)) }))
    : baseMenu;
  const searchItems = blocked ? menu.flatMap((g) => g.modules) : getModulesForRole(accountRole, who);

  return (
    <DashboardShell
      brand={{
        logo: <SchoolLogo url={branding?.logoUrl} size={38} />,
        name: branding?.name ?? school?.name ?? 'School',
        product: 'School Management',
      }}
      menu={menu}
      homePath="/"
      title={title}
      searchItems={searchItems}
      showNotifications={!blocked}
      onLogout={logout}
      storageKey="smc.sidebarCollapsed"
      banner={
        blocked && (
          <Notification type="warning" title="Your school can't use the system right now">
            {schoolAccess.message}
          </Notification>
        )
      }
      profileMenu={
        <ProfileMenu
          person={user}
          account={user.username ?? user.email}
          roleLabel={ROLE_LABELS[accountRole]}
          context={school ? `${school.name} · ${school.code.toUpperCase()}` : null}
          changePasswordPath="/change-password"
          onLogout={logout}
        />
      }
    />
  );
}
