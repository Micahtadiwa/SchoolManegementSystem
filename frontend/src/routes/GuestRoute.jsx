import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';

/** For pages like /login: signed-in users go straight to where they were heading. */
export default function GuestRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner block label="Loading…" />;
  if (user) return <Navigate to={location.state?.from?.pathname ?? '/'} replace />;
  return children;
}
