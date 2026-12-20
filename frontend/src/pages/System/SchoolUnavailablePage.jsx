import { CreditCard, LogOut, ShieldAlert, Clock } from 'lucide-react';
import { ROLES, SCHOOL_ACCESS_CODES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import styles from './SystemPage.module.css';

const TITLES = {
  [SCHOOL_ACCESS_CODES.PENDING_APPROVAL]: 'Waiting for approval',
  [SCHOOL_ACCESS_CODES.REJECTED]: 'Registration not approved',
  [SCHOOL_ACCESS_CODES.SUSPENDED]: 'School account suspended',
  [SCHOOL_ACCESS_CODES.INACTIVE]: 'School account closed',
  [SCHOOL_ACCESS_CODES.SUBSCRIPTION_EXPIRED]: 'Subscription expired',
};

/** Shown instead of a school page while the user's school can't use the system. */
export default function SchoolUnavailablePage() {
  const { user, schoolAccess, logout } = useAuth();
  const isAdmin = user?.role === ROLES.ADMIN;
  const pending = schoolAccess.code === SCHOOL_ACCESS_CODES.PENDING_APPROVAL;

  return (
    <div className={styles.wrap}>
      <Card>
        <EmptyState
          icon={pending ? Clock : ShieldAlert}
          tone={pending ? 'primary' : 'danger'}
          title={TITLES[schoolAccess.code] ?? 'School unavailable'}
          actions={
            isAdmin ? (
              <Button to="/account" variant="primary" icon={CreditCard}>Subscription & billing</Button>
            ) : (
              <Button icon={LogOut} onClick={logout}>Sign out</Button>
            )
          }
        >
          {schoolAccess.message}{' '}
          {isAdmin
            ? 'You can check the status and submit payment on the Subscription & billing page.'
            : 'Please contact your school administrator.'}
        </EmptyState>
      </Card>
    </div>
  );
}
