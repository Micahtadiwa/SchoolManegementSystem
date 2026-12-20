import { Navigate, useLocation } from 'react-router';
import { usePlatformAuth } from '../context/PlatformAuthContext.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

/** /platform/login: a signed-in platform admin goes straight to the console. */
export default function PlatformGuestRoute({ children }) {
  const { admin, loading } = usePlatformAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner block label="Loading…" />;
  if (admin) return <Navigate to={location.state?.from?.pathname ?? '/platform'} replace />;
  return children;
}
