import { useState } from 'react';
import { useParams } from 'react-router';
import { ArrowLeft, BarChart3, CheckCircle2, Circle, Download, Eye, RotateCcw, Search, Users } from 'lucide-react';
import { ROLE_LABELS } from '@smc/shared';
import { noticeService } from '../../services/noticeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import { downloadCsv } from '../../utils/csv.js';
import NoticesFrame from './components/NoticesFrame.jsx';
import { NoticeStatusBadge, PriorityBadge } from './components/NoticeBits.jsx';
import { useDebounced } from '../Fees/useFees.js';
import { formatDateTime, useUrlFilters } from './useNotices.js';
import styles from './Notices.module.css';

const PAGE_SIZE = 100;
const CSV_COLUMNS = [
  { header: 'Name', value: (r) => r.user.name },
  { header: 'Email', value: (r) => r.user.email },
  { header: 'Role', value: (r) => r.roleLabel },
  { header: 'Class', value: (r) => r.className ?? '' },
  { header: 'Received as', value: (r) => r.via ?? '' },
  { header: 'Status', value: (r) => (r.readAt ? 'Read' : 'Not read') },
  { header: 'First read', value: (r) => (r.readAt ? new Date(r.readAt).toISOString() : '') },
  { header: 'Last viewed', value: (r) => (r.lastViewedAt ? new Date(r.lastViewedAt).toISOString() : '') },
  { header: 'Views', value: (r) => r.viewCount },
];

/** /notices/:id/receipts — who received the notice and who has read it. */
export default function NoticeReceiptsPage() {
  const { id } = useParams();
  const [f, setF] = useUrlFilters(['role', 'level', 'class', 'state', 'q', 'page']);
  const q = useDebounced(f.q, 300);
  const query = { role: f.role, levelId: f.level, classId: f.class, state: f.state, q, page: f.page || 1, pageSize: PAGE_SIZE };
  const res = useAsync(() => noticeService.receipts(id, query), `${id}|${JSON.stringify(query)}`);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const d = res.data;
  const set = (changes) => setF({ ...changes, page: '' });

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const rows = [];
      for (let page = 1; page < 100; page++) {
        const r = await noticeService.receipts(id, { ...query, page, pageSize: 200 });
        rows.push(...r.rows);
        if (rows.length >= r.total || !r.rows.length) break;
      }
      downloadCsv(`read-receipts-${d.notice.title.slice(0, 40).replace(/[^\w-]+/g, '-')}.csv`, CSV_COLUMNS, rows);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'Recipient',
      primary: true,
      render: (r) => (
        <div className={styles.cellMain}>
          <span className={styles.strong}>{r.user.name}</span>
          <span className={styles.small}>{r.via ?? r.roleLabel}{!r.user.active ? ' · account inactive' : ''}</span>
        </div>
      ),
    },
    { key: 'role', header: 'Role', render: (r) => r.roleLabel },
    { key: 'class', header: 'Class', render: (r) => r.className ?? '—' },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (r.readAt ? <Badge tone="success"><CheckCircle2 size={12} aria-hidden="true" /> Read</Badge> : <Badge tone="neutral"><Circle size={12} aria-hidden="true" /> Not read</Badge>),
    },
    { key: 'readAt', header: 'First read', render: (r) => <span className={styles.num}>{r.readAt ? formatDateTime(r.readAt) : '—'}</span> },
    { key: 'last', header: 'Last viewed', render: (r) => <span className={styles.num}>{r.lastViewedAt ? formatDateTime(r.lastViewedAt) : '—'}</span> },
    { key: 'views', header: 'Views', align: 'right', render: (r) => <span className={styles.num}>{r.viewCount}</span> },
  ];

  let body;
  if (res.loading && !d) body = <LoadingSpinner block label="Loading read receipts…" />;
  else if (res.error) {
    body = <Notification type="error" title="Read receipts could not be loaded">{res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button></Notification>;
  } else {
    const s = d.summary;
    const filtered = Boolean(f.role || f.level || f.class || f.state || f.q);
    body = (
      <>
        <Card>
          <div className={styles.detailHead}>
            <div className={styles.detailBadges}><NoticeStatusBadge notice={d.notice} /><PriorityBadge notice={d.notice} /></div>
            <h2 className={styles.detailTitle}>{d.notice.title}</h2>
            {d.notice.publishedAt && <span className={styles.muted}>Published {formatDateTime(d.notice.publishedAt)}</span>}
          </div>
        </Card>
        <div className={styles.stats}>
          <DashboardCard icon={Users} label="Recipients" value={s.recipients.toLocaleString()} />
          <DashboardCard icon={CheckCircle2} tone="success" label="Read" value={s.read.toLocaleString()} to={`?state=read`} />
          <DashboardCard icon={Circle} tone="neutral" label="Not read" value={s.unread.toLocaleString()} to={`?state=unread`} />
          <DashboardCard icon={Eye} tone="accent" label="Read rate" value={s.readPercent == null ? '—' : `${s.readPercent}%`} />
        </div>
        {s.byRole.length > 0 && (
          <Card title="By recipient type" icon={BarChart3}>
            <ul className={styles.mini}>
              {s.byRole.map((r) => {
                const pct = r.recipients ? Math.round((r.read / r.recipients) * 100) : 0;
                return (
                  <li key={r.role}>
                    <button type="button" className={styles.linkButton} onClick={() => set({ role: f.role === r.role ? '' : r.role })} aria-pressed={f.role === r.role}>
                      {r.label}s
                    </button>
                    <span className={`${styles.meter} ${styles.roleMeter}`}>
                      <span className={styles.track}><span className={styles.fill} style={{ width: `${pct}%` }} /></span>
                      <span className={styles.meterValue}>{r.read}/{r.recipients} read ({pct}%)</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        <div className={styles.filters} role="search">
          <Input className={styles.grow} label="Search" icon={Search} placeholder="Name or email" value={f.q} onChange={(e) => set({ q: e.target.value })} />
          <Select label="Recipient type" placeholder="Everyone" value={f.role} onChange={(e) => set({ role: e.target.value })} options={s.byRole.map((r) => ({ value: r.role, label: `${ROLE_LABELS[r.role]}s` }))} />
          {d.filters.levels.length > 0 && <Select label="Grade" placeholder="All grades" value={f.level} onChange={(e) => set({ level: e.target.value })} options={d.filters.levels.map((l) => ({ value: String(l.id), label: l.name }))} />}
          {d.filters.classes.length > 0 && <Select label="Class" placeholder="All classes" value={f.class} onChange={(e) => set({ class: e.target.value })} options={d.filters.classes.map((c) => ({ value: c.id, label: c.name }))} />}
          <Select label="Status" value={f.state} onChange={(e) => set({ state: e.target.value })} options={[{ value: '', label: 'Read and not read' }, { value: 'read', label: 'Read' }, { value: 'unread', label: 'Not read' }]} />
        </div>
        {exportError && <Notification type="error" onClose={() => setExportError(null)}>{exportError}</Notification>}
        {!d.rows.length ? (
          <EmptyState icon={Users} title={filtered ? 'Nobody matches' : 'No recipients'}>
            {filtered ? 'Try other filters.' : 'Nobody with a sign-in account received this notice.'}
          </EmptyState>
        ) : (
          <Card padded={false} title={`${d.total.toLocaleString()} ${d.total === 1 ? 'person' : 'people'}`} actions={<Button size="sm" icon={Download} onClick={exportCsv} loading={exporting} loadingText="Exporting…">CSV</Button>}>
            <DataTable columns={columns} rows={d.rows} caption="Read receipts" />
            {d.total > PAGE_SIZE && <div className={styles.pager}><Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={(p) => setF({ page: String(p) })} /></div>}
          </Card>
        )}
        <p className={styles.small}>Class shows the student's class (for parents, their first child's) when the notice went out. First read never changes; later views only update “last viewed”.</p>
      </>
    );
  }

  return (
    <NoticesFrame canPublish title="Read receipts" description="Who received the notice and who has opened it." actions={<Button to={`/notices/${id}`} variant="ghost" icon={ArrowLeft}>Back to notice</Button>}>
      {body}
    </NoticesFrame>
  );
}
