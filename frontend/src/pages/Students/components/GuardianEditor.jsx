import { useEffect, useId, useState } from 'react';
import { Link2, Phone, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { GUARDIAN_RELATIONSHIPS } from '@smc/shared';
import { studentService } from '../../../services/studentService.js';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Notification from '../../../components/common/Notification.jsx';
import { emptyGuardian } from '../studentForm.js';
import styles from './GuardianEditor.module.css';

const MAX = 6;

/** Search existing parents of the school (e.g. for a sibling) and link one. */
function LinkExisting({ onPick, exclude }) {
  const id = useId();
  const [q, setQ] = useState('');
  const debounced = useDebouncedValue(q.trim(), 350);
  const [state, setState] = useState({ results: [], loading: false, error: null });

  useEffect(() => {
    if (debounced.length < 2) {
      setState({ results: [], loading: false, error: null });
      return undefined;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    studentService.searchGuardians(debounced).then(
      (results) => !cancelled && setState({ results, loading: false, error: null }),
      (error) => !cancelled && setState({ results: [], loading: false, error }),
    );
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const results = state.results.filter((g) => !exclude.includes(g.id));
  return (
    <div className={styles.link}>
      <Input
        id={id}
        label="Link an existing parent or guardian"
        hint="For brothers and sisters: search by name or phone number."
        icon={Search}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="e.g. Moyo or 0771…"
      />
      {state.error && <Notification type="error">{state.error.message}</Notification>}
      {debounced.length >= 2 && !state.loading && !state.error && (
        results.length ? (
          <ul className={styles.results}>
            {results.map((g) => (
              <li key={g.id}>
                <div className={styles.resultText}>
                  <strong>{g.firstName} {g.lastName}</strong>
                  <span>{g.phone}{g.children.length ? ` · parent of ${g.children.join(', ')}` : ''}</span>
                </div>
                <Button size="sm" icon={Link2} onClick={() => { onPick(g); setQ(''); }}>Link</Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.none}>No parent or guardian matches “{debounced}”.</p>
        )
      )}
    </div>
  );
}

/**
 * The student's parents and guardians: add, edit, remove, link an existing
 * one, and choose the main contact and emergency contacts.
 * `onChange(nextList)`; errors keyed 'guardians.0.phone' etc.
 */
export default function GuardianEditor({ guardians, onChange, errors = {}, canSearch = true }) {
  const set = (i, key, value) =>
    onChange(guardians.map((g, j) => {
      if (key === 'isPrimary') return { ...g, isPrimary: j === i ? value : value ? false : g.isPrimary };
      return j === i ? { ...g, [key]: value } : g;
    }));
  const remove = (i) => {
    const next = guardians.filter((_, j) => j !== i);
    if (next.length && !next.some((g) => g.isPrimary)) next[0] = { ...next[0], isPrimary: true };
    onChange(next);
  };
  const add = (g) => onChange([...guardians, g]);
  const field = (i, key) => ({
    value: guardians[i][key] ?? '',
    error: errors[`guardians.${i}.${key}`],
    onChange: (e) => set(i, key, e.target.value),
  });

  return (
    <div className={styles.editor}>
      {errors.guardians && <Notification type="error">{errors.guardians}</Notification>}

      {guardians.map((g, i) => (
        <Card
          key={g.key}
          title={g.firstName || g.lastName ? `${g.firstName} ${g.lastName}`.trim() : `Parent or guardian ${i + 1}`}
          subtitle={g.id ? 'Existing record: changes apply to every child they are linked to' : g.relationship || 'New'}
          icon={UserRound}
          actions={guardians.length > 1 && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove(i)}>Remove</Button>}
        >
          <div className={styles.fields}>
            <div className={styles.grid}>
              <Input label="First name" required maxLength={100} {...field(i, 'firstName')} />
              <Input label="Surname" required maxLength={100} {...field(i, 'lastName')} />
              <div>
                <Input label="Relationship to student" required maxLength={30} list={`rel-${g.key}`} {...field(i, 'relationship')} />
                <datalist id={`rel-${g.key}`}>{GUARDIAN_RELATIONSHIPS.map((r) => <option key={r} value={r} />)}</datalist>
              </div>
            </div>
            <div className={styles.grid}>
              <Input label="Phone number" required type="tel" icon={Phone} maxLength={50} {...field(i, 'phone')} />
              <Input label="Alternative phone" type="tel" maxLength={50} {...field(i, 'altPhone')} />
              <Input
                label="Email"
                type="email"
                hint={!g.id && g.createAccount !== false ? 'With an email, a parent sign-in account is made automatically' : undefined}
                {...field(i, 'email')}
              />
            </div>
            <div className={styles.grid2}>
              <Input label="Residential address" maxLength={500} {...field(i, 'address')} />
              <Input label="Occupation" maxLength={100} {...field(i, 'occupation')} />
            </div>
            <div className={styles.flags}>
              <Checkbox label="Main contact" checked={g.isPrimary} onChange={(e) => set(i, 'isPrimary', e.target.checked)} />
              <Checkbox label="Emergency contact" checked={g.isEmergencyContact} onChange={(e) => set(i, 'isEmergencyContact', e.target.checked)} />
              {!g.id && (
                <Checkbox label="Create a parent sign-in account" checked={g.createAccount !== false} onChange={(e) => set(i, 'createAccount', e.target.checked)} />
              )}
            </div>
          </div>
        </Card>
      ))}

      {guardians.length < MAX && (
        <div className={styles.addRow}>
          <Button icon={Plus} onClick={() => add(emptyGuardian(guardians.length === 0))}>Add another parent or guardian</Button>
        </div>
      )}
      {canSearch && guardians.length < MAX && (
        <LinkExisting
          exclude={guardians.map((g) => g.id).filter(Boolean)}
          onPick={(g) =>
            add({
              key: g.id, id: g.id, firstName: g.firstName, lastName: g.lastName, relationship: '',
              phone: g.phone ?? '', altPhone: g.altPhone ?? '', email: g.email ?? '', address: g.address ?? '', occupation: g.occupation ?? '',
              isPrimary: guardians.length === 0, isEmergencyContact: false,
            })
          }
        />
      )}
    </div>
  );
}
