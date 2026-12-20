import { Navigate, Outlet, useLocation } from 'react-router';
import { usePlatformAuth } from '../context/PlatformAuthContext.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

/** Sends anyone without a platform session to /platform/login. School sessions don't count. */
export default function PlatformProtectedRoute({ children }) {
  const { admin, loading } = usePlatformAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner block label="Loading the platform console…" />;
  if (!admin) return <Navigate to="/platform/login" replace state={{ from: location }} />;
  return children ?? <Outlet />;
}
