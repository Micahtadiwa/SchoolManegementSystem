import { RotateCcw } from 'lucide-react';
import Button from '../../components/common/Button.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import NoticesFrame from './components/NoticesFrame.jsx';
import NoticesDashboard from './NoticesDashboard.jsx';
import NoticeBoardPage from './NoticeBoardPage.jsx';
import { useNoticeOptions } from './useNotices.js';

/** /notices: the publisher dashboard for people who may publish, the notice board for everyone else. */
export default function NoticesPage() {
  const opts = useNoticeOptions();
  if (opts.loading && !opts.data) return <NoticesFrame><LoadingSpinner block label="Loading notices…" /></NoticesFrame>;
  if (opts.error) {
    return (
      <NoticesFrame>
        <Notification type="error" title="Notices could not be loaded">
          {opts.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={opts.reload}>Try again</Button>
        </Notification>
      </NoticesFrame>
    );
  }
  return opts.data.access.canPublish ? <NoticesDashboard options={opts.data} /> : <NoticeBoardPage options={opts.data} />;
}
