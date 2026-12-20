import { usePlatformAuth } from '../context/PlatformAuthContext.jsx';
import NoAccessPage from '../pages/System/NoAccessPage.jsx';

/**
 * Hides platform pages the admin's platform role can't use. The API refuses
 * those requests anyway (403); this only avoids showing a page that can't work.
 */
export default function PlatformRoleRoute({ roles, children }) {
  const { admin } = usePlatformAuth();
  if (!admin || !roles.includes(admin.role)) return <NoAccessPage platform />;
  return children;
}
