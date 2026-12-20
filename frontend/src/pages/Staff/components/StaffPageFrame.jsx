import { UserPlus, Users } from 'lucide-react';
import Button from '../../../components/common/Button.jsx';
import PageHeader from '../../../components/common/PageHeader.jsx';
import StaffNav from './StaffNav.jsx';
import styles from './StaffPageFrame.module.css';

/** Header, "Register staff member" button and the module's section links. */
export default function StaffPageFrame({ title = 'Teachers & Staff', description, actions, children }) {
  return (
    <div className={styles.page}>
      <PageHeader
        icon={Users}
        title={title}
        description={description ?? 'Employee records, departments, teaching assignments and sign-in accounts.'}
        actions={actions ?? <Button variant="primary" icon={UserPlus} to="/teachers/new">Register staff member</Button>}
      />
      <StaffNav />
      {children}
    </div>
  );
}
