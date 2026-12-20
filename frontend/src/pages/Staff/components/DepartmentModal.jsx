import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { DEPARTMENT_KINDS, DEPARTMENT_KIND_LABELS, departmentSchema, staffFullName, zodErrorPaths } from '@smc/shared';
import { staffService } from '../../../services/staffService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './StaffForms.module.css';

const EMPTY = { name: '', kind: 'support', description: '', headId: '', isActive: true };

/** Create a department or edit one (name, kind, head, active). `onSaved(department)`. */
export default function DepartmentModal({ open, department, onClose, onSaved }) {
  const editing = Boolean(department);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [people, setPeople] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm(department ? { name: department.name, kind: department.kind, description: department.description ?? '', headId: department.head?.id ?? '', isActive: department.isActive } : EMPTY);
    setErrors({});
    setError(null);
    // Current staff for "head of department" (the department's own staff first).
    staffService.list({ pageSize: 100, sort: 'name' }).then(
      (r) => setPeople(r.staff),
      () => setPeople([]),
    );
  }, [open, department]);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const check = departmentSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    try {
      const saved = editing ? await staffService.updateDepartment(department.id, check.data) : await staffService.createDepartment(check.data);
      onSaved(saved);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };
  const own = (p) => department && p.department?.id === department.id;
  const headOptions = (people ?? [])
    .map((p) => ({ value: p.id, label: `${staffFullName(p)} · ${p.jobTitle}`, group: own(p) ? 'In this department' : 'Other staff' }))
    .sort((a, b) => (a.group === b.group ? 0 : a.group === 'In this department' ? -1 : 1));

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={editing ? `Edit ${department.name}` : 'New department'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="department-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">{editing ? 'Save changes' : 'Create department'}</Button>
        </>
      }
    >
      <form id="department-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.grid2}>
          <Input label="Department name" required maxLength={100} value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
          <Select label="Kind" options={DEPARTMENT_KINDS.map((k) => ({ value: k, label: DEPARTMENT_KIND_LABELS[k] }))} value={form.kind} onChange={(e) => set('kind', e.target.value)} />
        </div>
        <Select
          label="Head of department"
          placeholder={people ? 'No head yet' : 'Loading staff…'}
          options={headOptions}
          value={form.headId}
          error={errors.headId}
          onChange={(e) => set('headId', e.target.value)}
          disabled={!people}
        />
        <Input label="Description" as="textarea" rows={2} maxLength={300} value={form.description} error={errors.description} onChange={(e) => set('description', e.target.value)} />
        <Checkbox label="Active (staff can be assigned to it)" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} />
      </form>
    </Modal>
  );
}
