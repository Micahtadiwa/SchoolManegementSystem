import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { CalendarClock, Megaphone, Paperclip, Send, Upload, Users } from 'lucide-react';
import {
  NOTICE_ATTACHMENT_ACCEPT,
  NOTICE_ATTACHMENT_MAX_BYTES,
  NOTICE_ATTACHMENTS_MAX,
  NOTICE_CATEGORIES,
  NOTICE_CATEGORY_LABELS,
  NOTICE_PRIORITIES,
  NOTICE_PRIORITY_LABELS,
  formatFileSize,
  noticeMimeForName,
} from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { noticeService } from '../../services/noticeService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import { cx } from '../../utils/cx.js';
import NoticesFrame from './components/NoticesFrame.jsx';
import MessageEditor from './components/MessageEditor.jsx';
import RecipientsEditor from './components/RecipientsEditor.jsx';
import { AttachmentList } from './components/NoticeBits.jsx';
import { announceNoticesChanged, fromLocalInput, readAsDataUrl, toLocalInput, useNoticeOptions } from './useNotices.js';
import styles from './Notices.module.css';

const EMPTY = { title: '', body: '', category: 'general', priority: 'normal', publisherName: '', timing: 'now', publishedAt: '', expiresAt: '', isPinned: false, targets: [] };

/** Checks a picked file in the browser (the API checks the bytes again). */
function fileProblem(file) {
  if (!noticeMimeForName(file.name)) return `${file.name}: this type of file is not allowed`;
  if (file.size > NOTICE_ATTACHMENT_MAX_BYTES) return `${file.name} is too large (max ${formatFileSize(NOTICE_ATTACHMENT_MAX_BYTES)})`;
  if (!file.size) return `${file.name} is empty`;
  return null;
}

/** /notices/new and /notices/:id/edit */
export default function NoticeFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const opts = useNoticeOptions();
  const [form, setForm] = useState(id ? null : EMPTY);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(null);
  const [formError, setFormError] = useState(null);
  const [notify, setNotify] = useState(true);
  const [renotify, setRenotify] = useState(false);
  const [queued, setQueued] = useState([]);
  const [fileMsg, setFileMsg] = useState(null);
  const [busyFile, setBusyFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    noticeService.get(id).then(
      (n) => {
        if (!live) return;
        if (!n.access?.canEdit) { setLoadError({ message: n.storedStatus === 'archived' ? 'This notice is archived. Restore it before editing.' : 'You can only edit notices you published.' }); return; }
        setNotice(n);
        setForm({
          title: n.title, body: n.body, category: n.category, priority: n.priority, publisherName: n.publisherName ?? '',
          timing: n.status === 'scheduled' || (n.status === 'draft' && n.publishedAt) ? 'schedule' : 'now',
          publishedAt: toLocalInput(n.publishedAt), expiresAt: toLocalInput(n.expiresAt), isPinned: n.isPinned,
          targets: (n.targets ?? []).map((t) => ({ ...t, name: t.name ?? undefined })),
        });
      },
      (err) => live && setLoadError(err),
    );
    return () => { live = false; };
  }, [id]);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const live = notice && notice.storedStatus !== 'draft';
  const fileCount = (notice?.attachments.length ?? 0) + queued.length;

  function addFiles(list) {
    const problems = [];
    const ok = [];
    for (const file of list) {
      const p = fileProblem(file);
      if (p) problems.push(p);
      else ok.push(file);
    }
    const room = NOTICE_ATTACHMENTS_MAX - fileCount;
    if (ok.length > room) problems.push(`Up to ${NOTICE_ATTACHMENTS_MAX} files per notice`);
    const take = ok.slice(0, Math.max(0, room));
    setFileMsg(problems.length ? problems.join('. ') : null);
    if (!take.length) return;
    if (notice) uploadNow(take);
    else setQueued((q) => [...q, ...take]);
  }

  async function uploadNow(files) {
    for (const file of files) {
      setBusyFile(file.name);
      try {
        const n = await noticeService.addAttachment(notice.id, { fileName: file.name, dataUrl: await readAsDataUrl(file) });
        setNotice((old) => ({ ...old, attachments: n.attachments }));
      } catch (err) {
        setFileMsg(`${file.name}: ${err.message}`);
      }
    }
    setBusyFile(null);
  }

  async function removeSaved(att) {
    setBusyFile(att.id);
    try {
      const n = await noticeService.removeAttachment(notice.id, att.id);
      setNotice((old) => ({ ...old, attachments: n.attachments }));
    } catch (err) {
      setFileMsg(err.message);
    } finally {
      setBusyFile(null);
    }
  }

  async function save(mode) {
    setSaving(mode);
    setFormError(null);
    const body = {
      title: form.title,
      body: form.body,
      category: form.category,
      priority: form.priority,
      publisherName: form.publisherName,
      publishedAt: form.timing === 'schedule' ? fromLocalInput(form.publishedAt) : live ? notice.publishedAt : null,
      expiresAt: fromLocalInput(form.expiresAt),
      isPinned: form.isPinned,
      targets: form.targets.map(({ name, label, ...t }) => t),
      mode: live ? 'publish' : mode,
      notify: live ? renotify : notify,
    };
    if (form.timing === 'schedule' && !form.publishedAt) {
      setErrors({ publishedAt: 'Choose when it goes live' });
      setSaving(null);
      return;
    }
    try {
      const res = id ? await noticeService.update(id, body) : await noticeService.create(body);
      const saved = res.notice;
      // Files picked before the first save go up now, one at a time.
      const failed = [];
      for (const file of queued) {
        try {
          await noticeService.addAttachment(saved.id, { fileName: file.name, dataUrl: await readAsDataUrl(file) });
        } catch (err) {
          failed.push(`${file.name}: ${err.message}`);
        }
      }
      announceNoticesChanged();
      const what = saved.status === 'draft' ? 'Draft saved' : saved.status === 'scheduled' ? `Scheduled for ${new Date(saved.publishedAt).toLocaleString()}` : live ? 'Changes saved' : 'Published';
      const reach = res.recipients ? ` for ${res.recipients.total} ${res.recipients.total === 1 ? 'person' : 'people'}` : '';
      const notified = res.notified ? ` ${res.notified} notified.` : '';
      navigate(`/notices/${saved.id}`, { state: { flash: { type: failed.length ? 'warning' : 'success', text: `${what}${saved.status !== 'draft' ? reach : ''}.${notified}${failed.length ? ` Some files were not attached: ${failed.join('; ')}` : ''}` } } });
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      const targetsMsg = Object.entries(fe).find(([k]) => k.startsWith('targets'))?.[1];
      setErrors({ ...fe, targets: targetsMsg });
      setFormError(err.message);
      setSaving(null);
    }
  }

  if ((opts.loading && !opts.data) || (id && !form && !loadError)) return <NoticesFrame canPublish><LoadingSpinner block label="Loading…" /></NoticesFrame>;
  if (opts.error || loadError) return <NoticesFrame canPublish={opts.data?.access.canPublish}><Notification type="error" title="This notice can't be edited">{(loadError ?? opts.error).message}</Notification></NoticesFrame>;
  const options = opts.data;
  if (!options.access.canPublish) {
    return (
      <NoticesFrame>
        <EmptyState icon={Megaphone} title="You can't publish notices">Ask an administrator if you need to send notices. They can allow your role under Notices → Overview.</EmptyState>
      </NoticesFrame>
    );
  }

  const publishLabel = form.timing === 'schedule' ? 'Schedule' : 'Publish now';
  return (
    <NoticesFrame canPublish title={id ? 'Edit notice' : 'New notice'} description={live ? 'Changes show at once. Recipients are notified again only if you choose to.' : 'Write the notice, choose who receives it, then publish now, schedule it or keep it as a draft.'}>
      {formError && <Notification type="error" title="Not saved" onClose={() => setFormError(null)}>{formError}</Notification>}
      <form className={styles.formGrid} onSubmit={(e) => { e.preventDefault(); save('publish'); }} noValidate>
        <div className={styles.stack}>
          <Card title="Notice" icon={Megaphone}>
            <div className={styles.stack}>
              <Input label="Title" required maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} error={errors.title} />
              <div className={styles.row}>
                <Select label="Category" value={form.category} onChange={(e) => set('category', e.target.value)} options={NOTICE_CATEGORIES.map((c) => ({ value: c, label: NOTICE_CATEGORY_LABELS[c] }))} error={errors.category} />
                <Input label="Published by" maxLength={100} placeholder={`${user.firstName} ${user.lastName}`.trim()} hint="Leave blank to show your name, or type e.g. “The Head” or “Sports department”." value={form.publisherName} onChange={(e) => set('publisherName', e.target.value)} error={errors.publisherName} />
              </div>
              <SegmentedControl label="Priority" options={NOTICE_PRIORITIES.map((p) => ({ value: p, label: NOTICE_PRIORITY_LABELS[p] }))} value={form.priority} onChange={(v) => set('priority', v)} />
              <MessageEditor required value={form.body} onChange={(v) => set('body', v)} error={errors.body} />
            </div>
          </Card>
          <Card title="Attachments" icon={Paperclip} subtitle={`PDF, Word, Excel, PowerPoint, text or images · up to ${formatFileSize(NOTICE_ATTACHMENT_MAX_BYTES)} each · ${NOTICE_ATTACHMENTS_MAX} files`}>
            <div className={styles.stack}>
              <label
                className={cx(styles.fileDrop, dragging && styles.dragging)}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles([...e.dataTransfer.files]); }}
              >
                <Upload size={20} aria-hidden="true" />
                <span><strong>Choose files</strong> or drop them here</span>
                <input ref={fileInput} type="file" multiple accept={NOTICE_ATTACHMENT_ACCEPT} onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} disabled={fileCount >= NOTICE_ATTACHMENTS_MAX} />
              </label>
              {busyFile && !notice?.attachments.some((a) => a.id === busyFile) && <LoadingSpinner label={`Uploading ${busyFile}…`} />}
              {fileMsg && <Notification type="error" onClose={() => setFileMsg(null)}>{fileMsg}</Notification>}
              {notice && <AttachmentList attachments={notice.attachments} onRemove={removeSaved} busyId={busyFile} showImages={false} />}
              {queued.length > 0 && (
                <ul className={styles.queued}>
                  {queued.map((f, i) => (
                    <li key={`${f.name}-${i}`}>
                      <span>{f.name} <span className={styles.small}>{formatFileSize(f.size)} · uploads when you save</span></span>
                      <Button size="sm" variant="ghost" onClick={() => setQueued((q) => q.filter((_, j) => j !== i))}>Remove</Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <div className={styles.stack}>
          <Card title="Recipients" icon={Users}>
            <RecipientsEditor targets={form.targets} onChange={(t) => set('targets', t)} options={options} error={errors.targets} />
          </Card>
          <Card title="Publishing" icon={CalendarClock}>
            <div className={styles.stack}>
              <SegmentedControl
                label="When"
                options={[{ value: 'now', label: live ? 'Keep date' : 'Now' }, { value: 'schedule', label: 'Choose date' }]}
                value={form.timing}
                onChange={(v) => set('timing', v)}
              />
              {form.timing === 'schedule' && <Input label="Publication date and time" type="datetime-local" value={form.publishedAt} onChange={(e) => set('publishedAt', e.target.value)} error={errors.publishedAt} hint="In the future = scheduled; it goes live by itself." />}
              <Input label="Expiry date (optional)" type="datetime-local" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} error={errors.expiresAt} hint="After this it leaves the board but stays in your history." />
              <Switch label="Pin to the top of the board" checked={form.isPinned} onChange={(v) => set('isPinned', v)} />
              {live ? (
                <Checkbox label="Notify recipients again about this change" checked={renotify} onChange={(e) => setRenotify(e.target.checked)} />
              ) : (
                <Checkbox label="Send recipients an in-app notification" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              )}
              <div className={styles.formActions}>
                <Button onClick={() => navigate(id ? `/notices/${id}` : '/notices')} disabled={Boolean(saving)}>Cancel</Button>
                {!live && <Button onClick={() => save('draft')} loading={saving === 'draft'} loadingText="Saving…" disabled={Boolean(saving)}>Save draft</Button>}
                <Button type="submit" variant="primary" icon={Send} loading={saving === 'publish'} loadingText="Saving…" disabled={Boolean(saving)}>{live ? 'Save changes' : publishLabel}</Button>
              </div>
            </div>
          </Card>
        </div>
      </form>
    </NoticesFrame>
  );
}
