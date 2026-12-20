import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { schoolLevelSchema, zodErrorPaths } from '@smc/shared';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import Switch from '../../../components/common/Switch.jsx';
import styles from './Forms.module.css';

/**
 * This school's settings for one shared grade or form: in use or not, a
 * description, and what students move up to at promotion.
 */
export default function GradeForm({ level, levels, onClose, onSave }) {
  const [form, setForm] = useState({ isActive: true, description: '', graduates: false, promotesToId: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!level) return;
    setForm({ isActive: level.isActive, description: level.description ?? '', graduates: level.graduates, promotesToId: level.promotesToId ? String(level.promotesToId) : '' });
    setErrors({});
    setError(null);
  }, [level]);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const later = (levels ?? []).filter((l) => level && l.sortOrder > level.sortOrder);

  async function submit(e) {
    e.preventDefault();
    const check = schoolLevelSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setError(null);
    try {
      await onSave(level.id, check.data);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(level)}
      onClose={() => !saving && onClose()}
      title={level ? `${level.name} settings` : ''}
      description="Grades and forms are shared by every school; these settings apply to yours only."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form="grade-form" icon={Save} loading={saving} loadingText="Saving…">Save</Button>
        </>
      }
    >
      <form id="grade-form" className={styles.form} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <Switch
          label="In use at this school"
          hint="Switched-off grades are hidden when creating classes and registering students. Refused while students are in its classes this year."
          checked={form.isActive}
          onChange={(v) => set('isActive', v)}
        />
        <Input as="textarea" rows={3} label="Description" value={form.description} onChange={(e) => set('description', e.target.value)} error={errors.description} hint="Optional, e.g. “ZIMSEC O Level year 1”." />
        <Switch
          label="Students finish school here"
          hint="At promotion, students in this grade graduate instead of moving up (e.g. Grade 7 in a primary-only school, Form 6)."
          checked={form.graduates}
          onChange={(v) => set('graduates', v)}
        />
        {!form.graduates && (
          <Select
            label="Promotes to"
            value={form.promotesToId}
            onChange={(e) => set('promotesToId', e.target.value)}
            error={errors.promotesToId}
            placeholder={`Next grade in order${level?.nextLevel && !level.promotesToId ? ` (${level.nextLevel.name})` : ''}`}
            options={later.map((l) => ({ value: String(l.id), label: `${l.name}${l.isActive ? '' : ' (switched off)'}` }))}
            hint="Leave as “next grade” unless students skip a grade (e.g. Form 4 → Form 5)."
          />
        )}
      </form>
    </Modal>
  );
}
