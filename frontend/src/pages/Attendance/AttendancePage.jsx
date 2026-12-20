import { ATTENDANCE_STAFF_ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import AttendanceDashboard from './AttendanceDashboard.jsx';
import MyAttendance from './MyAttendance.jsx';

/** /attendance: the dashboard for staff; parents and students see their own attendance. */
export default function AttendancePage() {
  const { user } = useAuth();
  return ATTENDANCE_STAFF_ROLES.includes(user?.role) ? <AttendanceDashboard /> : <MyAttendance />;
}
