import { RESULTS_VIEW_ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import ResultsDashboard from './ResultsDashboard.jsx';
import FamilyResults from './FamilyResults.jsx';

/** /results: the dashboard for admins and teachers, published results for parents and students. */
export default function ResultsPage() {
  const { user } = useAuth();
  return RESULTS_VIEW_ROLES.includes(user?.role) ? <ResultsDashboard /> : <FamilyResults />;
}
