import { ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import ExamDashboard from './ExamDashboard.jsx';
import FamilyExams from './FamilyExams.jsx';

/** /examinations: the dashboard for admins and teachers; published timetables for parents and students. */
export default function ExaminationsPage() {
  const { user } = useAuth();
  if (user?.role === ROLES.PARENT || user?.role === ROLES.STUDENT) return <FamilyExams />;
  return <ExamDashboard />;
}
