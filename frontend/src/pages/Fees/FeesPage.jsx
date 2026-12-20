import { FEE_STAFF_ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import FeesDashboard from './FeesDashboard.jsx';
import FamilyFees from './FamilyFees.jsx';

/** /fees: the financial overview for admins and bursars; parents (and students, if allowed) see their own fees. */
export default function FeesPage() {
  const { user } = useAuth();
  return FEE_STAFF_ROLES.includes(user?.role) ? <FeesDashboard /> : <FamilyFees />;
}
