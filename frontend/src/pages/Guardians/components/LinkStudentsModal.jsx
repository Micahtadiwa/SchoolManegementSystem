import { useEffect, useMemo, useState } from 'react';
import { Check, Link2, Plus, Search, X } from 'lucide-react';
import { guardianFullName, studentFullName } from '@smc/shared';
import { guardianService } from '../../../services/guardianService.js';
import { studentService } from '../../../services/studentService.js';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import Avatar from '../../../components/common/Avatar.jsx';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import { relationshipOptions } from './relationships.js';
import styles from './LinkStudentsModal.module.css';

const classLabel = (s) => s.currentClass?.name ?? 'No class this year';

/**
 * Search the school's students, choose one or more, and set the guardian's
 * relationship and primary / emergency contact for each. Saved in one request
 * (one transaction in the API). `onLinked(guardian, count)` on success.
 */
export default function LinkStudentsModal({ guardian, open, onClose, onLinked }) {
  const [q, setQ] = useState('');
  const debounced = useDebouncedValue(q.trim(), 300);
  const [results, setResults] = useState({ list: null, loading: false, error: null });
  const [selected, setSelected] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const linkedIds = useMemo(() => new Set(guardian.children.map((c) => c.id)), [guardian.children]);

  useEffect(() => {
    if (!open) {
      setQ('');
      setSelected([]);
      setErrors({});
      setError(null);
      setResults({ list: null, loading: false, error: null });
    }
  }, [open]);

  useEffect(() => {
    if (!open || debounced.length < 2) {
      setResults({ list: null, loading: false, error: null });
      return undefined;
    }
    let cancelled = false;
    setResults((r) => ({ ...r, loading: true, error: null }));
    studentService.list({ q: debounced, pageSize: 8 }).then(
      (r) => !cancelled && setResults({ list: r.students, loading: false, error: null }),
      (err) => !cancelled && setResults({ list: null, loading: false, error: err.message }),
    );
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const isChosen = (id) => selected.some((r) => r.student.id === id);
  const add = (s) =>
    setSelected((rows) => [...rows, { student: s, relationship: '', isPrimary: !s.primaryGuardian, isEmergencyContact: false }]);
  const drop = (id) => setSelected((rows) => rows.filter((r) => r.student.id !== id));
  const change = (id, key, value) => {
    setSelected((rows) => rows.map((r) => (r.student.id === id ? { ...r, [key]: value } : r)));
    setErrors((e) => ({ ...e, [id]: undefined }));
  };

  async function save() {
    const missing = Object.fromEntries(selected.filter((r) => !r.relationship).map((r) => [r.student.id, 'Choose the relationship']));
    if (Object.keys(missing).length) return setErrors(missing);
    setSaving(true);
    setError(null);
    try {
      const updated = await guardianService.linkStudents(
        guardian.id,
        selected.map((r) => ({ studentId: r.student.id, relationship: r.relationship, isPrimary: r.isPrimary, isEmergencyContact: r.isEmergencyContact })),
      );
      onLinked(updated, selected.length);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const name = guardianFullName(guardian);
  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      size="lg"
      title="Link students"
      description={`Find ${name}'s children in this school and say how they are related. A student can have several guardians, but only one primary contact.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" icon={Link2} onClick={save} loading={saving} loadingText="Linking…" disabled={!selected.length}>
            {selected.length > 1 ? `Link ${selected.length} students` : 'Link student'}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        {error && <Notification type="error">{error}</Notification>}
        <Input
          icon={Search}
          type="search"
          label="Search students"
          placeholder="Name or admission number"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          hint="Only students of your school are listed."
        />

        <div className={styles.results} aria-live="polite" aria-busy={results.loading}>
          {debounced.length < 2 ? (
            <p className={styles.muted}>Type at least two letters to search.</p>
          ) : results.error ? (
            <Notification type="error">{results.error}</Notification>
          ) : !results.list ? (
            <LoadingSpinner label="Searching…" />
          ) : !results.list.length ? (
            <p className={styles.muted}>No current students match “{debounced}”.</p>
          ) : (
            <ul className={styles.list}>
              {results.list.map((s) => {
                const linked = linkedIds.has(s.id);
                const chosen = isChosen(s.id);
                return (
                  <li key={s.id} className={styles.result}>
                    <Avatar person={s} src={s.photoUrl} size={32} />
                    <span className={styles.who}>
                      <strong>{studentFullName(s)}</strong>
                      <span>{s.admissionNumber} · {classLabel(s)}</span>
                    </span>
                    {linked ? (
                      <Badge tone="neutral">Already linked</Badge>
                    ) : chosen ? (
                      <Button size="sm" variant="ghost" icon={Check} onClick={() => drop(s.id)}>Chosen</Button>
                    ) : (
                      <Button size="sm" icon={Plus} onClick={() => add(s)}>Choose</Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {selected.length > 0 && (
          <section className={styles.chosen} aria-label="Chosen students">
            <h3 className={styles.heading}>Chosen ({selected.length})</h3>
            {selected.map((r) => {
              const s = r.student;
              const current = s.primaryGuardian;
              return (
                <div key={s.id} className={styles.row}>
                  <div className={styles.rowHead}>
                    <Avatar person={s} src={s.photoUrl} size={28} />
                    <span className={styles.who}>
                      <strong>{studentFullName(s)}</strong>
                      <span>{classLabel(s)}</span>
                    </span>
                    <Button size="sm" variant="ghost" iconOnly icon={X} aria-label={`Remove ${studentFullName(s)}`} onClick={() => drop(s.id)} />
                  </div>
                  <div className={styles.rowFields}>
                    <Select
                      label={`Relationship to ${s.firstName}`}
                      required
                      placeholder="Choose…"
                      options={relationshipOptions()}
                      value={r.relationship}
                      error={errors[s.id]}
                      onChange={(e) => change(s.id, 'relationship', e.target.value)}
                    />
                    <div className={styles.checks}>
                      <Checkbox
                        label="Primary contact"
                        checked={r.isPrimary}
                        disabled={!current}
                        onChange={(e) => change(s.id, 'isPrimary', e.target.checked)}
                      />
                      <p className={styles.hint}>
                        {!current
                          ? `${s.firstName} has no guardian yet, so ${name} becomes the primary contact.`
                          : r.isPrimary
                            ? `Replaces ${current.name} as primary contact (they stay linked).`
                            : `Primary contact stays ${current.name}.`}
                      </p>
                      <Checkbox label="Emergency contact" checked={r.isEmergencyContact} onChange={(e) => change(s.id, 'isEmergencyContact', e.target.checked)} />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </div>
    </Modal>
  );
}
