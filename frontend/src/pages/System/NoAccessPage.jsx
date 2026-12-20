import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { PLATFORM_ROLE_LABELS, ROLE_LABELS } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePlatformAuth } from '../../context/PlatformAuthContext.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import styles from './SystemPage.module.css';

/** `platform` = shown inside the platform console (platform roles, platform home). */
export default function NoAccessPage({ platform = false }) {
  const { user } = useAuth();
  const { admin } = usePlatformAuth();
  const roleLabel = platform ? admin && PLATFORM_ROLE_LABELS[admin.role] : user && ROLE_LABELS[user.accountRole ?? user.role];
  const home = platform ? '/platform' : '/';
  return (
    <div className={styles.wrap}>
      <Card>
        <EmptyState
          icon={ShieldAlert}
          tone="danger"
          title="You don't have access"
          actions={<Button to={home} icon={ArrowLeft}>Back to dashboard</Button>}
        >
          {roleLabel ? `Your role (${roleLabel}) can't open this page.` : "You can't open this page."} If you
          think this is a mistake, ask {platform ? 'a super administrator' : 'the school administrator'}.
        </EmptyState>
      </Card>
    </div>
  );
}
