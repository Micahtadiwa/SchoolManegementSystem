import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Archive, ArchiveRestore, ArrowLeft, BarChart3, CalendarClock, History, Paperclip, Pencil, Pin, PinOff, RotateCcw, Send, Trash2, Users } from 'lucide-react';
import { noticeService } from '../../services/noticeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import { cx } from '../../utils/cx.js';
import NoticesFrame from './components/NoticesFrame.jsx';
import { AttachmentList, MessageBody, NoticeStatusBadge, PinnedLabel, PriorityBadge } from './components/NoticeBits.jsx';
import { announceNoticesChanged, formatDateTime, useNoticeOptions } from './useNotices.js';
import styles from './Notices.module.css';

/** /notices/:id — the full notice. Opening it marks it read for a recipient. */
export default function NoticeDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const opts = useNoticeOptions();
  const res = useAsync(() => noticeService.get(id), id);
  const [notice, setNotice] = useState(null);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notifyOnPublish, setNotifyOnPublish] = useState(true);

  useEffect(() => {
    if (res.data) {
      setNotice(res.data);
      // Opening it may have marked it read: refresh the sidebar badge.
      if (res.data.isRecipient) announceNoticesChanged();
    }
  }, [res.data]);
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const canPublish = opts.data?.access.canPublish;
  if (res.loading && !notice) return <NoticesFrame canPublish={canPublish}><LoadingSpinner block label="Loading notice…" /></NoticesFrame>;
  if (res.error) {
    return (
      <NoticesFrame canPublish={canPublish}>
        {res.error.status === 404 ? (
          <EmptyState icon={Archive} title="Notice not available" actions={<Button to="/notices/board" icon={ArrowLeft}>Back to the board</Button>}>
            It may have been archived or removed, or it wasn't sent to you.
          </EmptyState>
        ) : (
          <Notification type="error" title="The notice could not be loaded">{res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button></Notification>
        )}
      </NoticesFrame>
    );
  }
  if (!notice) return null;
  const n = notice;
  const a = n.access ?? {};
  const manager = Boolean(n.targets);

  async function act(name, fn, message) {
    setBusy(name);
    setActionError(null);
    try {
      const updated = await fn();
      if (updated) setNotice((old) => ({ ...old, ...updated }));
      if (message) setFlash({ type: 'success', text: message });
      announceNoticesChanged();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  }

  const confirmations = {
    archive: {
      title: 'Archive this notice?',
      body: 'It leaves the notice board for everyone. You can restore it later; it will not notify anyone again.',
      label: 'Archive', tone: 'danger',
      run: async () => { setNotice(await noticeService.archive(n.id)); setFlash({ type: 'success', text: 'Notice archived.' }); announceNoticesChanged(); setConfirm(null); },
    },
    delete: {
      title: 'Delete this notice for good?',
      body: n.status === 'draft' ? 'The draft and its attachments are removed. This cannot be undone.' : 'The notice, its attachments and its read receipts are removed for everyone. This cannot be undone; archiving keeps the history.',
      label: 'Delete', tone: 'danger',
      run: async () => { await noticeService.remove(n.id); announceNoticesChanged(); navigate('/notices/manage', { replace: true }); },
    },
    publish: {
      title: n.publishedAt && new Date(n.publishedAt) > new Date() ? 'Schedule this notice?' : 'Publish this notice?',
      body: (
        <>
          <p>It goes to the recipients you chose{n.publishedAt && new Date(n.publishedAt) > new Date() ? ` on ${formatDateTime(n.publishedAt)}` : ' now'}.</p>
          <Checkbox label="Send recipients an in-app notification" checked={notifyOnPublish} onChange={(e) => setNotifyOnPublish(e.target.checked)} />
        </>
      ),
      label: 'Publish', tone: 'primary',
      run: async () => {
        const r = await noticeService.publish(n.id, { notify: notifyOnPublish });
        setNotice(r.notice);
        setFlash({ type: 'success', text: `${r.notice.status === 'scheduled' ? 'Scheduled' : 'Published'} for ${r.recipients?.total ?? 0} people.${r.notified ? ` ${r.notified} notified.` : ''}` });
        announceNoticesChanged();
        setConfirm(null);
      },
    },
  };
  const c = confirm && confirmations[confirm];
  const panelClass = n.priority === 'urgent' ? styles.urgentPanel : n.priority === 'important' ? styles.importantPanel : undefined;

  return (
    <NoticesFrame
      canPublish={canPublish}
      title="Notice"
      description={null}
      actions={<Button to={manager ? '/notices/manage' : '/notices/board'} variant="ghost" icon={ArrowLeft}>Back</Button>}
    >
      {flash && <Notification type={flash.type} onClose={() => setFlash(null)}>{flash.text}</Notification>}
      {actionError && <Notification type="error" onClose={() => setActionError(null)}>{actionError}</Notification>}
      {n.status === 'expired' && <Notification type="info" title="This notice has expired">It no longer shows on the notice board.</Notification>}
      {n.status === 'archived' && <Notification type="info" title="Archived">Recipients can't see this notice until it is restored.</Notification>}

      <div className={manager ? styles.grid2 : undefined}>
        <div className={styles.stack}>
          <Card className={panelClass}>
            <div className={styles.stack}>
              <header className={styles.detailHead}>
                <div className={styles.detailBadges}>
                  {n.isPinned && <PinnedLabel />}
                  <PriorityBadge notice={n} />
                  <Badge tone="neutral">{n.categoryLabel}</Badge>
                  {(manager || n.status !== 'published') && <NoticeStatusBadge notice={n} />}
                </div>
                <h2 className={styles.detailTitle}>{n.title}</h2>
                <div className={styles.detailMeta}>
                  <span>From <strong>{n.publisher}</strong></span>
                  {n.publishedAt && <span>{n.status === 'scheduled' ? 'Goes live' : 'Published'} <strong>{formatDateTime(n.publishedAt)}</strong></span>}
                  {n.expiresAt && <span>{n.status === 'expired' ? 'Expired' : 'Until'} <strong>{formatDateTime(n.expiresAt)}</strong></span>}
                  {n.isRecipient && n.readAt && <span>Read {formatDateTime(n.readAt)}</span>}
                </div>
              </header>
              <MessageBody text={n.body} />
            </div>
          </Card>
          {n.attachments.length > 0 && (
            <Card title="Attachments" icon={Paperclip} subtitle={`${n.attachments.length} file${n.attachments.length === 1 ? '' : 's'}`}>
              <AttachmentList attachments={n.attachments} />
            </Card>
          )}
        </div>

        {manager && (
          <div className={styles.stack}>
            <Card title="Manage" icon={Pencil}>
              <div className={styles.stack}>
                <div className={cx(styles.actions)}>
                  {a.canEdit && <Button to={`/notices/${n.id}/edit`} icon={Pencil}>Edit</Button>}
                  {a.canEdit && n.storedStatus === 'draft' && <Button variant="primary" icon={Send} onClick={() => setConfirm('publish')}>Publish</Button>}
                  {a.canPin && (
                    <Button icon={n.isPinned ? PinOff : Pin} loading={busy === 'pin'} onClick={() => act('pin', () => noticeService.pin(n.id, !n.isPinned), n.isPinned ? 'Unpinned.' : 'Pinned to the top of the board.')}>
                      {n.isPinned ? 'Unpin' : 'Pin'}
                    </Button>
                  )}
                  {a.canSeeReceipts && <Button to={`/notices/${n.id}/receipts`} icon={BarChart3}>Read receipts</Button>}
                  {a.canArchive && <Button icon={Archive} onClick={() => setConfirm('archive')}>Archive</Button>}
                  {a.canRestore && <Button icon={ArchiveRestore} loading={busy === 'restore'} onClick={() => act('restore', () => noticeService.restore(n.id), 'Restored. Recipients can see it again (no new notification).')}>Restore</Button>}
                  {a.canDelete && <Button variant="danger" icon={Trash2} onClick={() => setConfirm('delete')}>Delete</Button>}
                </div>
                {n.storedStatus !== 'draft' && (
                  <div className={styles.tight}>
                    <span className={styles.strong}>{n.readCount} of {n.recipients} read{n.readPercent != null ? ` (${n.readPercent}%)` : ''}</span>
                    <span className={styles.meter}><span className={styles.track}><span className={styles.fill} style={{ width: `${n.readPercent ?? 0}%` }} /></span></span>
                    {n.notifiedAt && <span className={styles.small}>Notified {formatDateTime(n.notifiedAt)}</span>}
                  </div>
                )}
                <span className={styles.small}>Written by {n.author?.name ?? '—'}{n.updatedBy ? ` · last changed by ${n.updatedBy}` : ''}{n.archivedBy ? ` · archived by ${n.archivedBy}` : ''}</span>
              </div>
            </Card>
            <Card title="Recipients" icon={Users}>
              {n.targets.length ? (
                <ul className={styles.targets}>{n.targets.map((t, i) => <li key={i}><Badge tone="primary">{t.label}</Badge></li>)}</ul>
              ) : (
                <p className={styles.muted}>Nobody chosen yet.</p>
              )}
              {n.status === 'scheduled' && <p className={styles.small}><CalendarClock size={12} aria-hidden="true" /> The list is checked again when it goes live.</p>}
            </Card>
            <Card title="History" icon={History}>
              {n.history?.length ? (
                <ul className={styles.history}>
                  {n.history.map((h) => (
                    <li key={h.id}>
                      <span>{h.summary}</span>
                      <span className={styles.small}>{formatDateTime(h.at)}{h.by ? ` · ${h.by}` : ''}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>No changes recorded.</p>
              )}
            </Card>
          </div>
        )}
      </div>

      {c && (
        <ConfirmationModal open onClose={() => setConfirm(null)} onConfirm={c.run} title={c.title} confirmLabel={c.label} tone={c.tone}>
          {c.body}
        </ConfirmationModal>
      )}
    </NoticesFrame>
  );
}
