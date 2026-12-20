import { useRef, useState } from 'react';
import { Download, ExternalLink, FileText, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { zodErrorPaths } from '@smc/shared';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { formatBytes } from '../../utils/images.js';
import { formatDate } from '../../utils/format.js';
import Button from './Button.jsx';
import Card from './Card.jsx';
import ConfirmationModal from './ConfirmationModal.jsx';
import EmptyState from './EmptyState.jsx';
import Input from './Input.jsx';
import Modal from './Modal.jsx';
import Notification from './Notification.jsx';
import Select from './Select.jsx';
import styles from './DocumentsCard.module.css';

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });

function UploadModal({ config, open, onClose, onUploaded }) {
  const { types, maxBytes, mimeTypes, schema, upload } = config;
  const TYPE_LABEL = Object.fromEntries(types.map((t) => [t.key, t.label]));
  const firstType = types[0].key;
  const fileRef = useRef(null);
  const [form, setForm] = useState({ type: firstType, title: '', file: null, fileName: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setForm({ type: firstType, title: '', file: null, fileName: '' });
    setErrors({});
    setError(null);
  };

  async function pick(file) {
    if (!file) return;
    setErrors((e) => ({ ...e, file: undefined }));
    if (!mimeTypes.includes(file.type)) return setErrors((e) => ({ ...e, file: 'Choose a PDF, JPEG or PNG file' }));
    if (file.size > maxBytes) return setErrors((e) => ({ ...e, file: `The file is ${formatBytes(file.size)}; the limit is ${formatBytes(maxBytes)}` }));
    const data = await readAsDataUrl(file);
    setForm((f) => ({
      ...f,
      file: data,
      fileName: file.name.slice(0, 200),
      title: f.title || (TYPE_LABEL[f.type] && f.type !== 'other' ? TYPE_LABEL[f.type] : file.name.replace(/\.[^.]+$/, '').slice(0, 150)),
    }));
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const check = schema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    try {
      const doc = await upload(form);
      onUploaded(doc);
      reset();
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const close = () => {
    if (saving) return;
    reset();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Upload a document"
      description={`PDF, JPEG or PNG, up to ${formatBytes(maxBytes)}.`}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
          <Button type="submit" form="doc-form" variant="primary" icon={Upload} loading={saving} loadingText="Uploading…">Upload</Button>
        </>
      }
    >
      <form id="doc-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <Select
          label="Document type"
          options={types.map((t) => ({ value: t.key, label: t.label }))}
          value={form.type}
          onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
        />
        <Input label="Title" required maxLength={150} value={form.title} error={errors.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        <div className={styles.filePick}>
          <input ref={fileRef} type="file" accept={mimeTypes.join(',')} className="sr-only" tabIndex={-1} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <Button icon={Upload} onClick={() => fileRef.current?.click()}>{form.file ? 'Choose another file' : 'Choose file'}</Button>
          <span className={styles.muted}>{form.fileName || 'No file chosen'}</span>
        </div>
        {errors.file && <p className={styles.error} role="alert">{errors.file}</p>}
      </form>
    </Modal>
  );
}

/**
 * A record's uploaded documents (PDF / JPEG / PNG kept in the database), with
 * upload, open, download and delete. Used by student and staff profiles.
 *
 * - documents: [{ id, type, title, fileName, mimeType, byteSize, createdAt, uploadedBy, url }]
 * - types: [{ key, label }]; maxBytes; mimeTypes; schema: the zod upload schema
 * - upload(form) -> Promise<document>; remove(document) -> Promise
 * - onChange(nextDocuments) after an upload or delete
 */
export default function DocumentsCard({ title = 'Documents', subtitle, documents = [], canManage, types, maxBytes, mimeTypes, schema, upload, remove, onChange }) {
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const TYPE_LABEL = Object.fromEntries(types.map((t) => [t.key, t.label]));
  const docs = documents;

  return (
    <Card
      title={title}
      subtitle={subtitle}
      icon={FileText}
      actions={canManage && <Button size="sm" variant="primary" icon={Upload} onClick={() => setUploading(true)}>Upload</Button>}
    >
      {docs.length === 0 ? (
        <EmptyState compact icon={FileText} title="No documents yet">Upload copies of documents to keep them with this record.</EmptyState>
      ) : (
        <ul className={styles.docs}>
          {docs.map((d) => {
            const Icon = d.mimeType === 'application/pdf' ? FileText : ImageIcon;
            return (
              <li key={d.id} className={styles.doc}>
                <span className={styles.docIcon}><Icon size={18} aria-hidden="true" /></span>
                <div className={styles.docText}>
                  <a href={d.url} target="_blank" rel="noreferrer" className={styles.docTitle}>{d.title}</a>
                  <span>{TYPE_LABEL[d.type] ?? d.type} · {d.fileName} · {formatBytes(d.byteSize)} · {formatDate(d.createdAt)}{d.uploadedBy ? ` · ${d.uploadedBy}` : ''}</span>
                </div>
                <div className={styles.docActions}>
                  <Button size="sm" variant="ghost" iconOnly icon={ExternalLink} aria-label={`Open ${d.title}`} onClick={() => window.open(d.url, '_blank', 'noopener')} />
                  <Button size="sm" variant="ghost" iconOnly icon={Download} aria-label={`Download ${d.title}`} onClick={() => window.open(`${d.url}&download=1`, '_blank', 'noopener')} />
                  {canManage && <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Delete ${d.title}`} onClick={() => setDeleting(d)} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <UploadModal
        config={{ types, maxBytes, mimeTypes, schema, upload }}
        open={uploading}
        onClose={() => setUploading(false)}
        onUploaded={(doc) => {
          setUploading(false);
          onChange([doc, ...docs]);
        }}
      />
      <ConfirmationModal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete document?"
        confirmLabel="Delete"
        busyLabel="Deleting…"
        icon={Trash2}
        onConfirm={async () => {
          await remove(deleting);
          onChange(docs.filter((x) => x.id !== deleting.id));
          setDeleting(null);
        }}
      >
        <p>“{deleting?.title}” will be deleted. This can't be undone.</p>
      </ConfirmationModal>
    </Card>
  );
}
