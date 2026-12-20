import { Link } from 'react-router';
import { Archive, BarChart3, Megaphone, PenSquare, RotateCcw, Search } from 'lucide-react';
import { NOTICE_CATEGORIES, NOTICE_CATEGORY_LABELS, NOTICE_PRIORITIES, NOTICE_PRIORITY_LABELS, NOTICE_STATUSES, NOTICE_STATUS_LABELS } from '@smc/shared';
import { noticeService } from '../../services/noticeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import NoticesFrame from './components/NoticesFrame.jsx';
import { NoticeStatusBadge, PinnedLabel, PriorityBadge } from './components/NoticeBits.jsx';
import { ReadMeter } from './NoticesDashboard.jsx';
import { useDebounced } from '../Fees/useFees.js';
import { formatDate, formatDateTime, useNoticeOptions, useUrlFilters } from './useNotices.js';
import styles from './Notices.module.css';

const PAGE_SIZE = 30;

/**
 * Publisher history: /notices/manage (every status, expired included) and
 * /notices/archived. Admins see the whole school, other publishers their own.
 */
export default function NoticeManagePage({ archived = false }) {
  const opts = useNoticeOptions();
  const [f, setF] = useUrlFilters(['q', 'status', 'category', 'priority', 'mine', 'page']);
  const q = useDebounced(f.q, 300);
  const status = archived ? 'archived' : f.status;
  const query = { q, status, category: f.category, priority: f.priority, mine: f.mine ? 'true' : undefined, page: f.page || 1, pageSize: PAGE_SIZE };
  const list = useAsync(() => noticeService.manage(query), JSON.stringify(query));
  const l = list.data;
  const set = (changes) => setF({ ...changes, page: '' });
  const isAdmin = opts.data?.access.isAdmin;

  const columns = [
    {
      key: 'title',
      header: 'Notice',
      primary: true,
      render: (n) => (
        <div className={styles.cellMain}>
          <Link to={`/notices/${n.id}`} className={styles.link}>{n.title}</Link>
          <span className={styles.small}>{n.categoryLabel}{n.attachments.length ? ` · ${n.attachments.length} file${n.attachments.length === 1 ? '' : 's'}` : ''}</span>
          <span className={styles.cellBadges}>{n.isPinned && <PinnedLabel />}<PriorityBadge notice={n} /></span>
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (n) => <NoticeStatusBadge notice={n} /> },
    { key: 'publisher', header: 'Publisher', render: (n) => n.publisher },
    {
      key: 'date',
      header: archived ? 'Archived' : 'Date',
      render: (n) => (
        <span className={styles.num}>
          {archived ? formatDate(n.archivedAt) : n.status === 'draft' ? `Edited ${formatDate(n.updatedAt)}` : n.status === 'scheduled' ? formatDateTime(n.publishedAt) : formatDate(n.publishedAt)}
          {n.expiresAt && !archived && <span className={styles.small}><br />Until {formatDate(n.expiresAt)}</span>}
        </span>
      ),
    },
    { key: 'read', header: 'Read', render: (n) => (n.status === 'draft' ? <span className={styles.small}>Not sent</span> : <ReadMeter notice={n} />) },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (n) => (
        <div className={`${styles.actions} ${styles.end}`}>
          {n.access.canSeeReceipts && <Button size="sm" variant="ghost" icon={BarChart3} to={`/notices/${n.id}/receipts`}>Receipts</Button>}
          {n.access.canEdit && <Button size="sm" variant="ghost" to={`/notices/${n.id}/edit`}>Edit</Button>}
        </div>
      ),
    },
  ];

  let body;
  if ((list.loading && !l) || (opts.loading && !opts.data)) body = <LoadingSpinner block label="Loading notices…" />;
  else if (list.error) body = <Notification type="error" title="Notices could not be loaded">{list.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={list.reload}>Try again</Button></Notification>;
  else if (!l.notices.length) {
    const filtered = Boolean(f.q || f.category || f.priority || f.mine || (!archived && f.status));
    body = filtered ? (
      <EmptyState icon={Search} title="No notices match">Try other words or fewer filters.</EmptyState>
    ) : archived ? (
      <EmptyState icon={Archive} title="Nothing archived">Archived notices leave the board and stay here, read-only, until restored.</EmptyState>
    ) : (
      <EmptyState icon={Megaphone} title="No notices yet" actions={<Button to="/notices/new" variant="primary" icon={PenSquare}>New notice</Button>}>Write your first notice.</EmptyState>
    );
  } else {
    body = (
      <Card padded={false}>
        <DataTable columns={columns} rows={l.notices} caption={archived ? 'Archived notices' : 'Notices'} />
        {l.total > PAGE_SIZE && <div className={styles.pager}><Pagination page={l.page} pageSize={l.pageSize} total={l.total} onChange={(p) => setF({ page: String(p) })} /></div>}
      </Card>
    );
  }

  return (
    <NoticesFrame
      canPublish
      title={archived ? 'Archived notices' : 'All notices'}
      description={archived ? 'Notices taken off the board. Restore one to show it again.' : isAdmin ? 'Every notice in the school, drafts, scheduled and expired included.' : 'The notices you published.'}
      actions={<Button to="/notices/new" variant="primary" icon={PenSquare}>New notice</Button>}
    >
      <div className={styles.filters} role="search">
        <Input className={styles.grow} label="Search" icon={Search} placeholder="Title or message" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        {!archived && <Select label="Status" placeholder="Any status" value={f.status} onChange={(e) => set({ status: e.target.value })} options={NOTICE_STATUSES.filter((s) => s !== 'archived').map((s) => ({ value: s, label: NOTICE_STATUS_LABELS[s] }))} />}
        <Select label="Category" placeholder="All categories" value={f.category} onChange={(e) => set({ category: e.target.value })} options={NOTICE_CATEGORIES.map((c) => ({ value: c, label: NOTICE_CATEGORY_LABELS[c] }))} />
        <Select label="Priority" placeholder="Any priority" value={f.priority} onChange={(e) => set({ priority: e.target.value })} options={NOTICE_PRIORITIES.map((p) => ({ value: p, label: NOTICE_PRIORITY_LABELS[p] }))} />
      </div>
      {isAdmin && <Checkbox label="Only notices I published" checked={Boolean(f.mine)} onChange={(e) => set({ mine: e.target.checked ? '1' : '' })} />}
      {body}
    </NoticesFrame>
  );
}
