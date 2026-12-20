import { useEffect, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { studentFullName, studentTransferSchema, zodErrorPaths } from '@smc/shared';
import { studentService } from '../../../services/studentService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import { todayIso } from '../../../utils/format.js';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import PlacementFields from './PlacementFields.jsx';
import { clearStudentOptions, useStudentOptions } from '../useStudentOptions.js';
import styles from './StudentModals.module.css';

/**
 * Move a student to another class: within the year (e.g. Form 1A -> Form 1B)
 * or into a new academic year. Kept in the student's class history.
 * `student` needs id, names and currentClass. `onDone(updatedStudent)`.
 */
export default function TransferClassModal({ student, open, onClose, onDone }) {
  const { options } = useStudentOptions();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !student) return;
    const c = student.currentClass;
    setForm({
      academicYear: c?.academicYear ?? options?.currentAcademicYear ?? String(new Date().getFullYear()),
      levelId: c?.levelId ? String(c.levelId) : '',
      stream: c?.stream ?? '',
      reason: '',
      effectiveDate: todayIso(),
    });
    setErrors({});
    setError(null);
  }, [open, student, options]);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const check = studentTransferSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    try {
      const updated = await studentService.transfer(student.id, form);
      clearStudentOptions();
      onDone(updated);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length || fe.levelId) setError(fe.levelId ?? err.message);
    } finally {
      setSaving(false);
    }
  }

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Transfer class"
      description={student ? `${studentFullName(student)} · now in ${student.currentClass ? `${student.currentClass.name} (${student.currentClass.academicYear})` : 'no class'}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="transfer-form" variant="primary" icon={ArrowRightLeft} loading={saving} loadingText="Moving…">Move student</Button>
        </>
      }
    >
      {form && (
        <form id="transfer-form" onSubmit={submit} noValidate className={styles.form}>
          {error && <Notification type="error">{error}</Notification>}
          <PlacementFields value={form} onChange={set} errors={errors} options={options} />
          <div className={styles.grid2}>
            <Input label="Effective date" type="date" value={form.effectiveDate} onChange={(e) => set('effectiveDate', e.target.value)} error={errors.effectiveDate} />
            <Input label="Reason" maxLength={300} placeholder="e.g. Parent request" value={form.reason} onChange={(e) => set('reason', e.target.value)} error={errors.reason} />
          </div>
        </form>
      )}
    </Modal>
  );
}
