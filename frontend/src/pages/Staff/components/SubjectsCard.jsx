import { useEffect, useState } from 'react';
import { BookOpen, Pencil, Plus, Save, Sparkles } from 'lucide-react';
import { SUBJECT_PHASE_LABELS, subjectSchema, zodErrorPaths } from '@smc/shared';
import { subjectService } from '../../../services/staffService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import EmptyState from '../../../components/common/EmptyState.jsx';
import Input from '../../../components/common/Input.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import { refreshStaffOptions } from '../useStaffOptions.js';
import pages from '../StaffPages.module.css';
import styles from './StaffForms.module.css';

const PHASES = ['both', 'ecd', 'primary', 'secondary'].map((value) => ({ value, label: SUBJECT_PHASE_LABELS[value] }));
const EMPTY = { name: '', code: '', phase: 'both', isActive: true };

function SubjectModal({ open, subject, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setForm(subject ? { name: subject.name, code: subject.code, phase: subject.phase ?? 'both', isActive: subject.isActive } : EMPTY);
    setErrors({});
    setError(null);
  }, [open, subject]);

  async function submit(e) {
    e.preventDefault();
    const check = subjectSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setError(null);
    try {
      onSaved(subject ? await subjectService.update(subject.id, check.data) : await subjectService.create(check.data));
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
  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      size="sm"
      title={subject ? `Edit ${subject.name}` : 'New subject'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="subject-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save</Button>
        </>
      }
    >
      <form id="subject-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <Input label="Subject name" required maxLength={100} value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
        <div className={styles.grid2}>
          <Input label="Code" required maxLength={20} placeholder="e.g. MATH" value={form.code} error={errors.code} onChange={(e) => set('code', e.target.value.toUpperCase())} />
          <Select label="Taught in" options={PHASES} value={form.phase} onChange={(e) => set('phase', e.target.value)} />
        </div>
        <Checkbox label="Active (can be assigned)" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} />
      </form>
    </Modal>
  );
}

/**
 * The school's subjects (shared Subject table, /api/subjects), as a quick
 * list beside teaching assignments. Classes & Subjects → Subjects is the full
 * page (grades per year, delete, filters).
 */
export default function SubjectsCard() {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    subjectService.list().then(setList, setError);
  }, []);

  async function addSuggested() {
    setBusy(true);
    try {
      setList(await subjectService.addSuggested());
      refreshStaffOptions();
      setNotice('Suggested subjects added. Edit or deactivate any you don’t teach.');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Subjects"
      subtitle="Used for teaching assignments"
      icon={BookOpen}
      actions={list?.length > 0 && <Button size="sm" icon={Plus} onClick={() => setEditing(null)}>Add</Button>}
    >
      {error && <Notification type="error">{error.message}</Notification>}
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {!list && !error ? <LoadingSpinner block label="Loading subjects…" /> : list?.length === 0 ? (
        <EmptyState
          compact
          icon={BookOpen}
          title="No subjects yet"
          actions={
            <>
              <Button variant="primary" icon={Sparkles} loading={busy} onClick={addSuggested}>Add common subjects</Button>
              <Button icon={Plus} onClick={() => setEditing(null)}>Add one</Button>
            </>
          }
        >
          Start with the usual primary and secondary subjects, or add your own.
        </EmptyState>
      ) : list && (
        <>
          <ul className={pages.subjectList}>
            {list.map((s) => (
              <li key={s.id} className={`${pages.subjectRow} ${s.isActive ? '' : pages.inactive}`}>
                <span className={pages.subjectName}>
                  <strong>{s.name}</strong>
                  <span>{s.code} · {SUBJECT_PHASE_LABELS[s.phase ?? 'both']} · {s.assignedCount} class{s.assignedCount === 1 ? '' : 'es'} with a teacher</span>
                </span>
                <span className={pages.chips}>
                  {!s.isActive && <Badge>Inactive</Badge>}
                  <Button size="sm" variant="ghost" iconOnly icon={Pencil} aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)} />
                </span>
              </li>
            ))}
          </ul>
          <Button variant="ghost" icon={Sparkles} loading={busy} onClick={addSuggested}>Add missing common subjects</Button>
        </>
      )}
      <SubjectModal
        open={editing !== undefined}
        subject={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(saved) => {
          setEditing(undefined);
          setList((l) => (l.some((x) => x.id === saved.id) ? l.map((x) => (x.id === saved.id ? saved : x)) : [...l, saved].sort((a, b) => a.name.localeCompare(b.name))));
          refreshStaffOptions();
        }}
      />
    </Card>
  );
}
