import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { studentFullName } from '@smc/shared';
import { guardianService } from '../../../services/guardianService.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import { relationshipOptions } from './relationships.js';
import styles from './LinkStudentsModal.module.css';

/** Change one guardian–student link: relationship, primary and emergency contact. */
export default function EditLinkModal({ guardian, child, open, onClose, onSaved }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && child) {
      setForm({ relationship: child.relationship, isPrimary: child.isPrimary, isEmergencyContact: child.isEmergencyContact });
      setError(null);
    }
  }, [open, child]);

  if (!child || !form) return null;
  const name = studentFullName(child);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const body = { relationship: form.relationship, isEmergencyContact: form.isEmergencyContact };
      if (form.isPrimary && !child.isPrimary) body.isPrimary = true;
      onSaved(await guardianService.updateLink(guardian.id, child.id, body));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={`Link to ${name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" icon={Save} onClick={save} loading={saving} loadingText="Saving…">Save</Button>
        </>
      }
    >
      <div className={styles.body}>
        {error && <Notification type="error">{error}</Notification>}
        <Select label="Relationship" required options={relationshipOptions(child.relationship)} value={form.relationship} onChange={(e) => setForm((f) => ({ ...f, relationship: e.target.value }))} />
        <div className={styles.checks}>
          <Checkbox label="Primary contact" checked={form.isPrimary} disabled={child.isPrimary} onChange={(e) => setForm((f) => ({ ...f, isPrimary: e.target.checked }))} />
          <p className={styles.hint}>
            {child.isPrimary
              ? `This guardian is ${child.firstName}'s primary contact. To change it, make another of ${child.firstName}'s guardians the primary contact.`
              : form.isPrimary
                ? `Replaces ${child.primaryContact?.name ?? 'the current primary contact'} (they stay linked).`
                : `Primary contact now: ${child.primaryContact?.name ?? 'none'}.`}
          </p>
          <Checkbox label="Emergency contact" checked={form.isEmergencyContact} onChange={(e) => setForm((f) => ({ ...f, isEmergencyContact: e.target.checked }))} />
        </div>
      </div>
    </Modal>
  );
}
