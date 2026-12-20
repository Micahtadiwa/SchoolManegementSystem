import { useEffect } from 'react';
import { PLATFORM_MODULES, PLATFORM_ROLE_LABELS, getPlatformMenuForRole, getPlatformModulesForRole } from '@smc/shared';
import { usePlatformAuth } from '../context/PlatformAuthContext.jsx';
import { useCurrentModule } from '../hooks/useCurrentModule.js';
import SchoolLogo from '../components/common/SchoolLogo.jsx';
import ProfileMenu from '../components/layout/ProfileMenu.jsx';
import DashboardShell from './DashboardShell.jsx';

import { PLATFORM_NAME } from '../utils/platform.js';

const EXTRA_TITLES = { '/platform/change-password': 'Change Password' };

/**
 * The PLATFORM administration layout (the SaaS owner's console). Its own
 * sidebar, menu and session, separate from any school. It shows every school,
 * but only through the platform API, which checks the platform role itself.
 */
export default function PlatformLayout() {
  const { admin, logout } = usePlatformAuth();
  const { title } = useCurrentModule(PLATFORM_MODULES, EXTRA_TITLES);

  useEffect(() => {
    document.title = `${title} · Platform Console`;
  }, [title]);

  return (
    <DashboardShell
      variant="platform"
      brand={{ logo: <SchoolLogo size={38} />, name: 'Platform Console', product: PLATFORM_NAME }}
      menu={getPlatformMenuForRole(admin.role)}
      homePath="/platform"
      title={title}
      searchItems={getPlatformModulesForRole(admin.role)}
      onLogout={logout}
      storageKey="smc.platformSidebarCollapsed"
      profileMenu={
        <ProfileMenu
          person={admin}
          account={admin.email}
          roleLabel={PLATFORM_ROLE_LABELS[admin.role]}
          context="Platform administration"
          changePasswordPath="/platform/change-password"
          onLogout={logout}
        />
      }
    />
  );
}
