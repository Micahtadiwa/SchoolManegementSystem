import { useAuth } from '../context/AuthContext.jsx';
import SchoolUnavailablePage from '../pages/System/SchoolUnavailablePage.jsx';

/**
 * While the user's school can't be used (pending approval, rejected, suspended,
 * subscription expired), school pages show why instead of loading. Pages marked
 * `availableWhenBlocked` in MODULES (the subscription page) still open.
 * The API enforces the same rule with 403 on every school route.
 */
export default function SchoolAccessRoute({ module, children }) {
  const { schoolAccess } = useAuth();
  if (!schoolAccess.allowed && !module?.availableWhenBlocked) return <SchoolUnavailablePage />;
  return children;
}
