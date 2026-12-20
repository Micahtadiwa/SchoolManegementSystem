import { useState } from 'react';
import { Link } from 'react-router';
import { Archive, CalendarClock, CheckCircle2, FileEdit, Megaphone, Newspaper, PenSquare, Pin, RotateCcw, Settings, Users } from 'lucide-react';
import { noticeService } from '../../services/noticeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import NoticesFrame from './components/NoticesFrame.jsx';
import { NoticeStatusBadge, PinnedLabel, PriorityBadge } from './components/NoticeBits.jsx';
import { formatDate, formatDateTime } from './useNotices.js';
import styles from './Notices.module.css';

export function ReadMeter({ notice }) {
  if (notice.readPercent == null) return <span className={styles.small}>—</span>;
  return (
    <span className={styles.meter} title={`${notice.readCount} of ${notice.recipients} read`}>
      <span className={styles.track}><span className={styles.fill} style={{ width: `${notice.readPercent}%` }} /></span>
      <span className={styles.meterValue}>{notice.readCount}/{notice.recipients}</span>
    </span>
  );
}

function MiniList({ notices, empty, when = 'published' }) {
  if (!notices.length) return <p className={styles.muted}>{empty}</p>;
  return (
    <ul className={styles.mini}>
      {notices.map((n) => (
        <li key={n.id}>
          <div className={styles.miniMain}>
            <Link to={`/notices/${n.id}`}>{n.title}</Link>
            <span className={styles.small}>
              {n.categoryLabel} · {when === 'scheduled' ? `Goes live ${formatDateTime(n.publishedAt)}` : when === 'archived' ? `Archived ${formatDate(n.archivedAt)}` : formatDate(n.publishedAt)} · {n.publisher}
            </span>
            <span className={styles.cellBadges}>
              {n.isPinned && when !== 'pinned' && <PinnedLabel />}
              <PriorityBadge notice={n} />
              {when === 'pinned' && <NoticeStatusBadge notice={n} />}
            </span>
          </div>
          <div className={styles.miniSide}>{when !== 'scheduled' && <ReadMeter notice={n} />}</div>
        </li>
      ))}
    </ul>
  );
}

/** Admins choose which staff roles may publish notices. */
function PublisherSettings() {
  const s = useAsync(() => noticeService.settings(), 'notice-settings');
  const [roles, setRoles] = useState(null);
  const [state, setState] = useState({ saving: false, error: null, saved: false });
  if (s.loading && !s.data) return <LoadingSpinner label="Loading…" />;
  if (s.error) return <Notification type="error">{s.error.message}</Notification>;
  const current = roles ?? s.data.settings.publisherRoles;
  const changed = JSON.stringify([...current].sort()) !== JSON.stringify([...s.data.settings.publisherRoles].sort());
  async function save() {
    setState({ saving: true, error: null, saved: false });
    try {
      await noticeService.saveSettings({ publisherRoles: current });
      await s.reload();
      setRoles(null);
      setState({ saving: false, error: null, saved: true });
    } catch (err) {
      setState({ saving: false, error: err.message, saved: false });
    }
  }
  return (
    <div className={styles.tight}>
      <p className={styles.muted}>Administrators can always publish. Allow these roles too. Teachers (on unless you switch them off) send to staff and to the students and parents of the classes they teach:</p>
      {s.data.roleOptions.map((r) => (
        <Checkbox
          key={r.value}
          label={`${r.label}s`}
          checked={current.includes(r.value)}
          onChange={(e) => { setState((x) => ({ ...x, saved: false })); setRoles(e.target.checked ? [...current, r.value] : current.filter((v) => v !== r.value)); }}
        />
      ))}
      {state.error && <Notification type="error">{state.error}</Notification>}
      {state.saved && <Notification type="success" onClose={() => setState((x) => ({ ...x, saved: false }))}>Saved.</Notification>}
      <div className={styles.actions}>
        <Button size="sm" variant="primary" onClick={save} disabled={!changed} loading={state.saving} loadingText="Saving…">Save</Button>
      </div>
    </div>
  );
}

/** /notices for publishers: counts, read receipts, recent / pinned / scheduled / archived notices. */
export default function NoticesDashboard({ options }) {
  const dash = useAsync(() => noticeService.dashboard(), 'notice-dashboard');
  const d = dash.data;
  const isAdmin = options.access.isAdmin;
  const actions = <Button to="/notices/new" variant="primary" icon={PenSquare}>New notice</Button>;

  let body;
  if (dash.loading && !d) body = <LoadingSpinner block label="Loading notices…" />;
  else if (dash.error) body = <Notification type="error" title="Notices could not be loaded">{dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button></Notification>;
  else {
    const c = d.counts;
    body = (
      <>
        <div className={styles.stats}>
          <DashboardCard icon={Megaphone} label={d.scope === 'school' ? 'All notices' : 'My notices'} value={c.total} note={c.expired ? `${c.expired} expired` : undefined} to="/notices/manage" />
          <DashboardCard icon={CheckCircle2} tone="success" label="Published" value={c.published} to="/notices/manage?status=published" />
          <DashboardCard icon={FileEdit} tone="neutral" label="Drafts" value={c.draft} to="/notices/manage?status=draft" />
          <DashboardCard icon={CalendarClock} tone="accent" label="Scheduled" value={c.scheduled} to="/notices/manage?status=scheduled" />
          <DashboardCard icon={Pin} label="Pinned" value={c.pinned} />
          <DashboardCard icon={Users} tone="neutral" label="Recipients reached" value={d.recipients.total.toLocaleString()} note={d.recipients.readPercent == null ? 'No notices sent yet' : `${d.recipients.read.toLocaleString()} read · ${d.recipients.unread.toLocaleString()} unread (${d.recipients.readPercent}% read)`} />
        </div>
        {!c.total ? (
          <EmptyState icon={Megaphone} title="No notices yet" actions={actions}>
            Write your first notice: choose who receives it, add files if needed, then publish now or schedule it.
          </EmptyState>
        ) : (
          <div className={styles.grid2}>
            <div className={styles.stack}>
              <Card title="Recently published" icon={Newspaper} actions={<Button size="sm" variant="ghost" to="/notices/manage?status=published">See all</Button>}>
                <MiniList notices={d.recent} empty="Nothing published yet." />
              </Card>
              <Card title="Scheduled" icon={CalendarClock}>
                <MiniList notices={d.scheduled} when="scheduled" empty="Nothing scheduled." />
              </Card>
            </div>
            <div className={styles.stack}>
              <Card title="Pinned" icon={Pin}>
                <MiniList notices={d.pinned} when="pinned" empty="No pinned notices. Pin important notices to keep them at the top of the board." />
              </Card>
              <Card title="Recently archived" icon={Archive} actions={<Button size="sm" variant="ghost" to="/notices/archived">See all</Button>}>
                <MiniList notices={d.archived} when="archived" empty="Nothing archived." />
              </Card>
              {isAdmin && (
                <Card title="Who can publish" icon={Settings}>
                  <PublisherSettings />
                </Card>
              )}
            </div>
          </div>
        )}
        {!c.total && isAdmin && (
          <Card title="Who can publish" icon={Settings}>
            <PublisherSettings />
          </Card>
        )}
        {!isAdmin && <p className={styles.muted}>Showing only the notices you published.</p>}
      </>
    );
  }
  return (
    <NoticesFrame canPublish actions={actions} description={d?.scope === 'mine' ? 'Your notices and who has read them.' : 'Every notice in the school, who received it and who has read it.'}>
      {body}
    </NoticesFrame>
  );
}
