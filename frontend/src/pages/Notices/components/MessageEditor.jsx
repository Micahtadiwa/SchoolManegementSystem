import { useId, useRef, useState } from 'react';
import { Bold, Eye, Italic, List, ListOrdered, PenLine } from 'lucide-react';
import { cx } from '../../../utils/cx.js';
import { MessageBody } from './NoticeBits.jsx';
import styles from './MessageEditor.module.css';

/**
 * A simple message editor: plain text with a small toolbar for **bold**,
 * _italic_ and lists, plus a preview. The project has no rich text editor, and
 * plain text keeps notices safe to show everywhere (web, phone, notifications).
 */
export default function MessageEditor({ label = 'Message', value, onChange, error, max = 10000, required }) {
  const id = useId();
  const ref = useRef(null);
  const [preview, setPreview] = useState(false);

  function wrap(before, after = before, placeholder = 'text') {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const picked = value.slice(s, e) || placeholder;
    const next = `${value.slice(0, s)}${before}${picked}${after}${value.slice(e)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + picked.length);
    });
  }

  function list(numbered) {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const start = value.lastIndexOf('\n', s - 1) + 1;
    const end = value.indexOf('\n', e) === -1 ? value.length : value.indexOf('\n', e);
    const lines = value.slice(start, end).split('\n');
    const done = lines.map((l, i) => (numbered ? `${i + 1}. ${l.replace(/^\s*(\d+[.)]|[-*•])\s+/, '')}` : `- ${l.replace(/^\s*(\d+[.)]|[-*•])\s+/, '')}`)).join('\n');
    onChange(`${value.slice(0, start)}${done}${value.slice(end)}`);
    requestAnimationFrame(() => el.focus());
  }

  const tools = [
    { label: 'Bold', icon: Bold, run: () => wrap('**') },
    { label: 'Italic', icon: Italic, run: () => wrap('_') },
    { label: 'Bulleted list', icon: List, run: () => list(false) },
    { label: 'Numbered list', icon: ListOrdered, run: () => list(true) },
  ];

  return (
    <div className={cx(styles.field, error && styles.hasError)}>
      <div className={styles.labelRow}>
        <label htmlFor={id} className={styles.label}>
          {label}
          {required && <span className={styles.req} aria-hidden="true"> *</span>}
        </label>
        <div className={styles.modes} role="group" aria-label="Editor mode">
          <button type="button" className={cx(styles.mode, !preview && styles.modeOn)} aria-pressed={!preview} onClick={() => setPreview(false)}>
            <PenLine size={14} aria-hidden="true" /> Write
          </button>
          <button type="button" className={cx(styles.mode, preview && styles.modeOn)} aria-pressed={preview} onClick={() => setPreview(true)}>
            <Eye size={14} aria-hidden="true" /> Preview
          </button>
        </div>
      </div>
      <div className={styles.box}>
        {!preview && (
          <div className={styles.toolbar} role="toolbar" aria-label="Formatting">
            {tools.map(({ label: l, icon: Icon, run }) => (
              <button key={l} type="button" className={styles.tool} onClick={run} title={l} aria-label={l}>
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
        {preview ? (
          <div className={styles.preview}>{value.trim() ? <MessageBody text={value} /> : <p className={styles.empty}>Nothing to preview yet.</p>}</div>
        ) : (
          <textarea
            id={id}
            ref={ref}
            className={styles.textarea}
            value={value}
            maxLength={max}
            rows={12}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={`${id}-msg`}
            placeholder="Write the notice. Use the buttons for bold, italic and lists; web links become clickable."
          />
        )}
      </div>
      <div id={`${id}-msg`} className={styles.footer}>
        <span className={error ? styles.error : undefined}>{error ?? 'Tip: **bold**, _italic_, start a line with "- " for a list.'}</span>
        <span className={styles.count}>{value.length.toLocaleString()} / {max.toLocaleString()}</span>
      </div>
    </div>
  );
}
