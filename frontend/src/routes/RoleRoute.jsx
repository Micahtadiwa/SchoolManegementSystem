import { Outlet } from 'react-router';
import { roleAllowsModule } from '@smc/shared';
import { useAuth } from '../context/AuthContext.jsx';
import NoAccessPage from '../pages/System/NoAccessPage.jsx';

/**
 * Shows the "You don't have access" page unless the user's (base) role is in
 * `roles` and, with `moduleKey`, their position may open that module (a clerk
 * or deputy principal has module limits).
 */
export default function RoleRoute({ roles, moduleKey, children }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <NoAccessPage />;
  if (moduleKey && !roleAllowsModule(user.accountRole ?? user.role, moduleKey)) return <NoAccessPage />;
  return children ?? <Outlet />;
}
