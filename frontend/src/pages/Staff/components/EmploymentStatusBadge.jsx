import StatusBadge from '../../../components/common/StatusBadge.jsx';
import { STAFF_STATUS } from '../../../utils/status.js';

/** Active / On leave / Suspended / Left. */
export default function EmploymentStatusBadge({ status, className }) {
  return <StatusBadge map={STAFF_STATUS} value={status} className={className} />;
}
