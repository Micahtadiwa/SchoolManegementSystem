import { useState } from 'react';
import { HeartPulse, Pencil, Save, ShieldAlert } from 'lucide-react';
import { STUDENT_MEDICAL_FIELDS, studentMedicalSchema, zodErrorPaths } from '@smc/shared';
import { studentService } from '../../../services/studentService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import Input from '../../../components/common/Input.jsx';
import Notification from '../../../components/common/Notification.jsx';
import styles from './ProfilePanels.module.css';

const LABELS = {
  medicalConditions: 'Known medical conditions',
  allergies: 'Allergies',
  medication: 'Medication',
  medicalNotes: 'Special medical instructions',
};
const LIMITS = { medicalConditions: 1000, allergies: 500, medication: 500, medicalNotes: 1000 };

/** Medical information: read, and edited in place by admins and teachers. */
export default function MedicalPanel({ student, onSaved, readOnly = false }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const medical = student.medical;

  const start = () => {
    setForm(Object.fromEntries(STUDENT_MEDICAL_FIELDS.map((k) => [k, medical[k] ?? ''])));
    setErrors({});
    setError(null);
    setEditing(true);
  };

  async function save(e) {
    e.preventDefault();
    const check = studentMedicalSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setError(null);
    try {
      const saved = await studentService.updateMedical(student.id, form);
      onSaved(saved);
      setEditing(false);
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const hasAny = STUDENT_MEDICAL_FIELDS.some((k) => medical[k]);
  return (
    <Card
      title="Medical information"
      subtitle="Confidential: only admins and teachers can see this"
      icon={HeartPulse}
      actions={!readOnly && !editing && <Button size="sm" icon={Pencil} onClick={start}>Edit</Button>}
    >
      {editing ? (
        <form onSubmit={save} noValidate className={styles.stack}>
          {error && <Notification type="error">{error}</Notification>}
          {STUDENT_MEDICAL_FIELDS.map((k) => (
            <Input
              key={k}
              as="textarea"
              rows={k === 'medicalNotes' ? 3 : 2}
              label={LABELS[k]}
              maxLength={LIMITS[k]}
              value={form[k]}
              error={errors[k]}
              onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
            />
          ))}
          <div className={styles.buttons}>
            <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save</Button>
          </div>
        </form>
      ) : (
        <div className={styles.stack}>
          {(medical.allergies || medical.medicalConditions) && (
            <Notification type="warning" title="Check before giving food or medicine">
              {[medical.allergies && `Allergies: ${medical.allergies}`, medical.medicalConditions && `Conditions: ${medical.medicalConditions}`].filter(Boolean).join(' · ')}
            </Notification>
          )}
          {!hasAny && <p className={styles.muted}><ShieldAlert size={15} aria-hidden="true" /> No medical information recorded.</p>}
          <DetailList columns={2} items={STUDENT_MEDICAL_FIELDS.map((k) => ({ label: LABELS[k], value: medical[k], wide: k === 'medicalNotes' }))} />
        </div>
      )}
    </Card>
  );
}
