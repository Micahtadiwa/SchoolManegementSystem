import { useMemo, useState } from 'react';
import { Crown, Plus, X } from 'lucide-react';
import Button from '../../../components/common/Button.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './InvigilatorAssignment.module.css';

const STATUS = { on_leave: 'on leave', suspended: 'suspended' };

/**
 * Pick one or more invigilators for a sitting, one of them chief.
 * value: [{ staffId, isChief }]; staff: [{ id, name, status, staffType }];
 * busy: Map staffId → what they invigilate at the same time (from /exams/invigilators).
 */
export default function InvigilatorAssignment({ value, onChange, staff, busy, takenElsewhere = [], label = 'Invigilators' }) {
  const [adding, setAdding] = useState('');
  const byId = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const chosen = new Set(value.map((v) => v.staffId));
  const options = staff
    .filter((s) => !chosen.has(s.id))
    .map((s) => {
      const notes = [busy?.get(s.id)?.length ? `busy: ${busy.get(s.id).join(', ')}` : null, STATUS[s.status], takenElsewhere.includes(s.id) ? 'in another venue' : null].filter(Boolean);
      return { value: s.id, label: `${s.name}${notes.length ? ` (${notes.join('; ')})` : ''}`, group: s.staffType === 'teaching' ? 'Teaching staff' : 'Support staff' };
    });

  const add = () => {
    if (!adding) return;
    onChange([...value, { staffId: adding, isChief: value.length === 0 }]);
    setAdding('');
  };
  const remove = (id) => {
    const next = value.filter((v) => v.staffId !== id);
    if (next.length && !next.some((v) => v.isChief)) next[0] = { ...next[0], isChief: true };
    onChange(next);
  };
  const makeChief = (id) => onChange(value.map((v) => ({ ...v, isChief: v.staffId === id })));

  return (
    <div className={styles.wrap}>
      <span className={styles.label}>{label}</span>
      {value.length > 0 ? (
        <ul className={styles.list}>
          {value.map((v) => {
            const s = byId.get(v.staffId);
            const clash = busy?.get(v.staffId);
            return (
              <li key={v.staffId} className={styles.item} data-warn={clash?.length || (s && s.status !== 'active') ? 'true' : undefined}>
                <span className={styles.name}>
                  {s?.name ?? 'Unknown staff member'}
                  {v.isChief && <span className={styles.chief}><Crown size={12} aria-hidden="true" /> Chief</span>}
                  {clash?.length > 0 && <span className={styles.warn}>Busy: {clash.join(', ')}</span>}
                  {s && s.status !== 'active' && <span className={styles.warn}>{STATUS[s.status]}</span>}
                </span>
                {!v.isChief && <Button size="sm" variant="ghost" onClick={() => makeChief(v.staffId)}>Make chief</Button>}
                <Button size="sm" variant="ghost" iconOnly icon={X} aria-label={`Remove ${s?.name ?? 'invigilator'}`} onClick={() => remove(v.staffId)} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.muted}>No invigilator yet.</p>
      )}
      <div className={styles.add}>
        <Select label="Add invigilator" hideLabel placeholder="Choose a staff member" value={adding} options={options} onChange={(e) => setAdding(e.target.value)} />
        <Button size="sm" icon={Plus} onClick={add} disabled={!adding}>Add</Button>
      </div>
    </div>
  );
}
