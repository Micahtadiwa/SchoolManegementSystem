import { ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import TimetableDashboard from './TimetableDashboard.jsx';
import MyTimetable from './MyTimetable.jsx';

/** /timetable: the overview for admins; teachers, parents and students see their own published timetable. */
export default function TimetablePage() {
  const { user } = useAuth();
  return user?.role === ROLES.ADMIN ? <TimetableDashboard /> : <MyTimetable />;
}
