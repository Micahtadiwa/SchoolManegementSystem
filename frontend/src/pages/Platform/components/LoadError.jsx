import Notification from '../../../components/common/Notification.jsx';
import Button from '../../../components/common/Button.jsx';

/** "Couldn't load …" with a retry button. A 403 means the platform role can't see it. */
export default function LoadError({ error, onRetry, what = 'this' }) {
  return (
    <Notification type="error" title={`Couldn't load ${what}`}>
      {error?.status === 403 ? "Your platform role doesn't allow this." : error?.message}{' '}
      {onRetry && error?.status !== 403 && <Button size="sm" variant="ghost" onClick={onRetry}>Try again</Button>}
    </Notification>
  );
}
