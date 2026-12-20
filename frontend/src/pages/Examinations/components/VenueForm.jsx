import { useState } from 'react';
import { Save } from 'lucide-react';
import { venueSchema, zodErrorPaths } from '@smc/shared';
import { examService } from '../../../services/examService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Switch from '../../../components/common/Switch.jsx';
import styles from './ExamForms.module.css';

/** Add / edit an exam venue (name, code, seats, location, in use). */
export default function VenueForm({ open, onClose, venue, onSaved }) {
  const [form, setForm] = useState(() => ({ name: venue?.name ?? '', code: venue?.code ?? '', capacity: venue ? String(venue.capacity) : '', location: venue?.location ?? '', notes: venue?.notes ?? '', isActive: venue?.isActive ?? true }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const parsed = venueSchema.safeParse(form);
    if (!parsed.success) return setErrors(zodErrorPaths(parsed.error));
    setErrors({});
    setSaving(true);
    try {
      onSaved(venue ? await examService.updateVenue(venue.id, parsed.data) : await examService.createVenue(parsed.data));
    } catch (err) {
      setErrors({ ...fieldErrorsFrom(err), ...(err.code === 'VENUE_CODE_TAKEN' ? { code: err.message } : {}) });
      if (err.code !== 'VENUE_CODE_TAKEN') setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={venue ? `Edit ${venue.name}` : 'Add a venue'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="venue-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save venue</Button>
        </>
      }
    >
      <form id="venue-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.grid}>
          <Input label="Name" required maxLength={100} placeholder="e.g. Main Hall" value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} className={styles.wide} />
          <Input label="Code" required maxLength={20} placeholder="e.g. HALL" value={form.code} error={errors.code} onChange={(e) => set('code', e.target.value.toUpperCase())} />
          <Input label="Seats" required type="number" min={1} max={2000} value={form.capacity} error={errors.capacity} onChange={(e) => set('capacity', e.target.value)} />
          <Input label="Location" maxLength={150} placeholder="e.g. Block B, ground floor" value={form.location} error={errors.location} onChange={(e) => set('location', e.target.value)} className={styles.wide} />
          <Input as="textarea" rows={2} label="Notes" maxLength={500} value={form.notes} error={errors.notes} onChange={(e) => set('notes', e.target.value)} className={styles.wide} />
        </div>
        <Switch label="In use for examinations" checked={form.isActive} onChange={(v) => set('isActive', typeof v === 'boolean' ? v : v.target.checked)} />
      </form>
    </Modal>
  );
}
