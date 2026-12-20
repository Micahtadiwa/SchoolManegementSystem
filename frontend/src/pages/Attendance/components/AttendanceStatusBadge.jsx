import { ATTENDANCE_STATUS_LABELS, ATTENDANCE_STATUS_TONES } from '@smc/shared';
import Badge from '../../../components/common/Badge.jsx';

/** Present / Absent / Late / Excused, or "Not marked". Always a label, never colour alone. */
export default function AttendanceStatusBadge({ status, className }) {
  if (!status) return <Badge className={className}>Not marked</Badge>;
  return <Badge tone={ATTENDANCE_STATUS_TONES[status]} dot className={className}>{ATTENDANCE_STATUS_LABELS[status]}</Badge>;
}
