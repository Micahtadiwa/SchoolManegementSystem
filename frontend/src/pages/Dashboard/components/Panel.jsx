import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { getModule } from '@smc/shared';
import { useAuth } from '../../../context/AuthContext.jsx';
import Card from '../../../components/common/Card.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Notification from '../../../components/common/Notification.jsx';
import styles from './Panel.module.css';

/**
 * Dashboard section card with a title, optional "View all" link to a module,
 * and loading / error handling for its data.
 */
export default function Panel({ title, subtitle, icon, moduleKey, loading, error, onRetry, className, children }) {
  const { user } = useAuth();
  const mod = moduleKey ? getModule(moduleKey) : null;
  const showLink = mod && mod.roles.includes(user.role);

  return (
    <Card
      as="section"
      title={title}
      subtitle={subtitle}
      icon={icon}
      className={className}
      actions={
        showLink && (
          <Link to={mod.path} className={styles.viewAll}>
            View all <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        )
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading…" className={styles.loading} />
      ) : error ? (
        <Notification type="error">
          Couldn't load this section.{' '}
          {onRetry && <button type="button" className={styles.retry} onClick={onRetry}>Try again</button>}
        </Notification>
      ) : (
        children
      )}
    </Card>
  );
}
