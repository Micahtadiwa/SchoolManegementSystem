import StaffDirectory from './components/StaffDirectory.jsx';
import StaffPageFrame from './components/StaffPageFrame.jsx';

/** Every employee: search, filter by department, type and status, and act on them. */
export default function StaffDirectoryPage() {
  return (
    <StaffPageFrame>
      <StaffDirectory />
    </StaffPageFrame>
  );
}
