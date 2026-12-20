import { Fragment } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Download, FileText, Image as ImageIcon, Paperclip, Pin, Siren } from 'lucide-react';
import { NOTICE_PRIORITY_TONES, NOTICE_STATUS_TONES } from '@smc/shared';
import { imageUrl } from '../../../services/brandingService.js';
import Badge from '../../../components/common/Badge.jsx';
import { cx } from '../../../utils/cx.js';
import { formatDate } from '../useNotices.js';
import styles from './NoticeBits.module.css';

export function PriorityBadge({ notice }) {
  if (notice.priority === 'normal') return null;
  const Icon = notice.priority === 'urgent' ? Siren : AlertTriangle;
  return (
    <Badge tone={NOTICE_PRIORITY_TONES[notice.priority]}>
      <Icon size={12} aria-hidden="true" /> {notice.priorityLabel}
    </Badge>
  );
}

export function NoticeStatusBadge({ notice }) {
  return <Badge tone={NOTICE_STATUS_TONES[notice.status]} dot>{notice.statusLabel}</Badge>;
}

export function PinnedLabel() {
  return (
    <span className={styles.pinned}>
      <Pin size={12} aria-hidden="true" /> Pinned
    </span>
  );
}

// ---------------------------------------------------------------------------
// Message text: **bold**, _italic_, "- " lists and web links. Rendered as React
// elements (never as HTML), so nothing typed in a notice can run as code.
// ---------------------------------------------------------------------------

const INLINE = /(\*\*[^*]+\*\*|(?<![\w])_[^_]+_(?![\w])|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
function inline(text, keyBase) {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (!part) return null;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>;
    if (/^https?:\/\//.test(part)) return <a key={key} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

export function MessageBody({ text, className }) {
  const blocks = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', lines: para });
    para = [];
  };
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const item = raw.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = raw.match(/^\s*\d+[.)]\s+(.*)$/);
    if (item || numbered) {
      flushPara();
      const type = numbered ? 'ol' : 'ul';
      if (!list || list.type !== type) blocks.push((list = { type, items: [] }));
      list.items.push((item ?? numbered)[1]);
    } else if (!raw.trim()) {
      flushPara();
      list = null;
    } else {
      list = null;
      para.push(raw);
    }
  }
  flushPara();
  return (
    <div className={cx(styles.message, className)}>
      {blocks.map((b, i) => {
        if (b.type === 'p') return <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `${i}-${j}`)}</Fragment>)}</p>;
        const List = b.type;
        return <List key={i}>{b.items.map((t, j) => <li key={j}>{inline(t, `${i}-${j}`)}</li>)}</List>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

export function AttachmentList({ attachments, onRemove, busyId, showImages = true }) {
  if (!attachments?.length) return null;
  const images = showImages ? attachments.filter((a) => a.isImage) : [];
  return (
    <div className={styles.attachments}>
      {images.length > 0 && (
        <div className={styles.gallery}>
          {images.map((a) => (
            <a key={a.id} href={imageUrl(a.url)} target="_blank" rel="noopener noreferrer" className={styles.thumb}>
              <img src={imageUrl(a.url)} alt={a.fileName} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <ul className={styles.files}>
        {attachments.map((a) => {
          const Icon = a.isImage ? ImageIcon : FileText;
          return (
            <li key={a.id}>
              <Icon size={18} aria-hidden="true" className={styles.fileIcon} />
              <span className={styles.fileName}>
                <strong>{a.fileName}</strong>
                <small>{a.size}</small>
              </span>
              <a className={styles.fileAction} href={`${imageUrl(a.url)}&download=1`} download={a.fileName} aria-label={`Download ${a.fileName}`}>
                <Download size={15} aria-hidden="true" /> Download
              </a>
              {onRemove && (
                <button type="button" className={styles.fileRemove} onClick={() => onRemove(a)} disabled={busyId === a.id}>
                  {busyId === a.id ? 'Removing…' : 'Remove'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Board card
// ---------------------------------------------------------------------------

export function NoticeCard({ notice, showStatus = false, extra }) {
  const unread = notice.isRead === false;
  return (
    <article className={cx(styles.card, styles[notice.priority], notice.isPinned && styles.isPinned, unread && styles.unread)}>
      <div className={styles.cardTop}>
        <div className={styles.badges}>
          {notice.isPinned && <PinnedLabel />}
          <PriorityBadge notice={notice} />
          <Badge tone="neutral">{notice.categoryLabel}</Badge>
          {showStatus && <NoticeStatusBadge notice={notice} />}
          {!showStatus && notice.status === 'expired' && <Badge tone="neutral">Expired</Badge>}
        </div>
        {unread && <span className={styles.unreadDot}>New</span>}
      </div>
      <h3 className={styles.cardTitle}>
        <Link to={`/notices/${notice.id}`} className={styles.cardLink}>{notice.title}</Link>
      </h3>
      <p className={styles.preview}>{notice.preview}</p>
      <div className={styles.meta}>
        <span>{notice.publisher}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={notice.publishedAt ?? notice.createdAt}>{formatDate(notice.publishedAt ?? notice.createdAt)}</time>
        {notice.attachments.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className={styles.clip}><Paperclip size={13} aria-hidden="true" /> {notice.attachments.length} attachment{notice.attachments.length === 1 ? '' : 's'}</span>
          </>
        )}
        {extra}
      </div>
    </article>
  );
}
