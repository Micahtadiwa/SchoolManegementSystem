import { CheckCheck, Inbox, Pin, RotateCcw, Search } from 'lucide-react';
import { NOTICE_CATEGORIES, NOTICE_CATEGORY_LABELS, NOTICE_PRIORITIES, NOTICE_PRIORITY_LABELS } from '@smc/shared';
import { noticeService } from '../../services/noticeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import NoticesFrame from './components/NoticesFrame.jsx';
import { NoticeCard } from './components/NoticeBits.jsx';
import { useDebounced } from '../Fees/useFees.js';
import { useNoticeOptions, useUrlFilters } from './useNotices.js';
import styles from './Notices.module.css';

const PAGE_SIZE = 20;

/** The notices sent to me: pinned first, then newest. Expired notices only when asked. */
export default function NoticeBoardPage({ options: given }) {
  const own = useNoticeOptions();
  const options = given ?? own.data;
  const [f, setF] = useUrlFilters(['q', 'category', 'priority', 'state', 'from', 'to', 'expired', 'page']);
  const q = useDebounced(f.q, 300);
  const query = { q, category: f.category, priority: f.priority, state: f.state, from: f.from, to: f.to, includeExpired: f.expired ? 'true' : undefined, page: f.page || 1, pageSize: PAGE_SIZE };
  const board = useAsync(() => noticeService.board(query), JSON.stringify(query));
  const b = board.data;
  const filtered = Boolean(f.q || f.category || f.priority || f.state || f.from || f.to);
  const set = (changes) => setF({ ...changes, page: '' });

  let body;
  if (board.loading && !b) body = <LoadingSpinner block label="Loading notices…" />;
  else if (board.error) body = <Notification type="error" title="Notices could not be loaded">{board.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={board.reload}>Try again</Button></Notification>;
  else if (!b.pinned.length && !b.notices.length) {
    body = filtered ? (
      <EmptyState icon={Search} title="No notices match" actions={<Button onClick={() => setF({ q: '', category: '', priority: '', state: '', from: '', to: '', page: '' })}>Clear filters</Button>}>
        Try other words or fewer filters.
      </EmptyState>
    ) : (
      <EmptyState icon={Inbox} title="No notices for you yet">Notices the school sends you will appear here.</EmptyState>
    );
  } else {
    body = (
      <>
        {b.pinned.length > 0 && (
          <section className={styles.tight} aria-labelledby="pinned-title">
            <h2 id="pinned-title" className={styles.sectionTitle}><Pin size={16} aria-hidden="true" /> Pinned</h2>
            <div className={styles.list}>{b.pinned.map((n) => <NoticeCard key={n.id} notice={n} />)}</div>
          </section>
        )}
        <section className={styles.tight} aria-labelledby="latest-title">
          {b.pinned.length > 0 && <h2 id="latest-title" className={styles.sectionTitle}>Latest notices</h2>}
          {b.notices.length ? (
            <div className={styles.list}>{b.notices.map((n) => <NoticeCard key={n.id} notice={n} />)}</div>
          ) : (
            <p className={styles.muted}>No other notices{filtered ? ' match these filters' : ''}.</p>
          )}
          {b.total > PAGE_SIZE && <Pagination page={b.page} pageSize={b.pageSize} total={b.total} onChange={(p) => setF({ page: String(p) })} />}
        </section>
      </>
    );
  }

  return (
    <NoticesFrame
      title="Notice board"
      canPublish={options?.access.canPublish}
      description={b ? (b.unread ? `${b.unread} unread notice${b.unread === 1 ? '' : 's'}.` : 'You are all caught up.') : 'Notices and announcements sent to you.'}
    >
      <div className={styles.filters} role="search">
        <Input className={styles.grow} label="Search" icon={Search} placeholder="Title or message" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <Select label="Category" placeholder="All categories" value={f.category} onChange={(e) => set({ category: e.target.value })} options={NOTICE_CATEGORIES.map((c) => ({ value: c, label: NOTICE_CATEGORY_LABELS[c] }))} />
        <Select label="Priority" placeholder="Any priority" value={f.priority} onChange={(e) => set({ priority: e.target.value })} options={NOTICE_PRIORITIES.map((p) => ({ value: p, label: NOTICE_PRIORITY_LABELS[p] }))} />
        <Select label="Show" value={f.state} onChange={(e) => set({ state: e.target.value })} options={[{ value: '', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'read', label: 'Read' }]} />
        <Input label="From" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} />
        <Input label="To" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} />
      </div>
      <Checkbox label="Include expired notices" checked={Boolean(f.expired)} onChange={(e) => set({ expired: e.target.checked ? '1' : '' })} />
      {b?.unread === 0 && b.notices.length > 0 && !filtered && <p className={styles.muted}><CheckCheck size={14} aria-hidden="true" /> Everything here has been read.</p>}
      {body}
    </NoticesFrame>
  );
}
