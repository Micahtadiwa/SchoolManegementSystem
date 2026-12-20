import { useId, useRef, useState } from 'react';
import { ImageUp, Trash2, Upload } from 'lucide-react';
import { prepareImage, formatBytes } from '../../utils/images.js';
import { cx } from '../../utils/cx.js';
import Button from './Button.jsx';
import styles from './ImageUpload.module.css';

/**
 * Pick, preview and remove an image. The picked file is shrunk in the browser
 * (utils/images.js) and handed over as a data URL; nothing is uploaded until
 * the form is saved.
 *
 * - value: image URL / data URL to preview, or null
 * - onChange(dataUrl | null): null = remove
 * - maxPx, maxBytes, square, photo: see prepareImage
 * - shape: 'square' (logos) or 'wide' (backgrounds)
 */
export default function ImageUpload({
  label,
  hint,
  error,
  value,
  onChange,
  maxPx,
  maxBytes,
  square = false,
  photo = false,
  shape = 'square',
  removable = true,
  className,
}) {
  const id = useId();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [info, setInfo] = useState(null);
  const [dragging, setDragging] = useState(false);

  async function take(file) {
    if (!file) return;
    setBusy(true);
    setLocalError(null);
    try {
      const img = await prepareImage(file, { maxPx, maxBytes, square, photo });
      setInfo(`${img.width}×${img.height}px · ${formatBytes(img.bytes)}`);
      onChange(img.dataUrl);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const shownError = localError ?? error;
  return (
    <div className={cx(styles.field, className)}>
      {label && <span className={styles.label} id={`${id}-label`}>{label}</span>}
      <div
        className={cx(styles.box, styles[shape], dragging && styles.dragging, shownError && styles.hasError)}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files?.[0]);
        }}
      >
        <div className={styles.preview}>
          {value ? (
            <img src={value} alt="" className={styles.image} referrerPolicy="no-referrer" />
          ) : (
            <span className={styles.placeholder}><ImageUp size={22} aria-hidden="true" /></span>
          )}
        </div>
        <div className={styles.body}>
          <p className={styles.prompt}>{value ? 'Drop a new image here to replace it' : 'Drop an image here, or choose a file'}</p>
          <div className={styles.actions}>
            <Button size="sm" icon={Upload} loading={busy} loadingText="Preparing…" onClick={() => fileRef.current?.click()} aria-describedby={`${id}-label`}>
              {value ? 'Replace' : 'Upload'}
            </Button>
            {value && removable && (
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => { setInfo(null); setLocalError(null); onChange(null); }}>
                Remove
              </Button>
            )}
          </div>
          {info && !shownError && <p className={styles.info}>Ready to save · {info}</p>}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className={styles.file}
          tabIndex={-1}
          onChange={(e) => take(e.target.files?.[0])}
        />
      </div>
      {shownError ? <span className={styles.error} role="alert">{shownError}</span> : hint ? <span className={styles.hint}>{hint}</span> : null}
    </div>
  );
}
