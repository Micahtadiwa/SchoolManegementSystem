import { useLocation } from 'react-router';
import { ArrowLeft, Compass } from 'lucide-react';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import styles from './SystemPage.module.css';

export default function NotFoundPage() {
  const { pathname } = useLocation();
  const home = pathname.startsWith('/platform') ? '/platform' : '/';
  return (
    <div className={styles.wrap}>
      <Card>
        <EmptyState
          icon={Compass}
          badge={<span className={styles.code}>404</span>}
          title="Page not found"
          actions={<Button to={home} icon={ArrowLeft}>Back to dashboard</Button>}
        >
          There's no page at <code>{pathname}</code>. It may have moved, or the link may be wrong.
        </EmptyState>
      </Card>
    </div>
  );
}
