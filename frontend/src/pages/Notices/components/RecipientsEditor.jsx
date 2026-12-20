import { useEffect, useId, useRef, useState } from 'react';
import { Plus, Search, Users, X } from 'lucide-react';
import { NOTICE_TARGET_LABELS, ROLE_LABELS } from '@smc/shared';
import { noticeService } from '../../../services/noticeService.js';
import { useDebounced } from '../../Fees/useFees.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import Select from '../../../components/common/Select.jsx';
import { cx } from '../../../utils/cx.js';
import styles from './RecipientsEditor.module.css';

const GROUPS = ['everyone', 'staff', 'parents', 'students'];
const PEOPLE = [
  { value: 'user', label: 'Anyone' },
  { value: 'student', label: 'Students' },
  { value: 'guardian', label: 'Parents' },
  { value: 'staff_member', label: 'Staff' },
];
const ID_FIELDS = ['levelId', 'classId', 'studentId', 'guardianId', 'staffId', 'userRole', 'userId'];

/** Same target? (kind + chosen id) */
const sameTarget = (a, b) => a.kind === b.kind && ID_FIELDS.every((f) => (a[f] ?? null) === (b[f] ?? null));

export function targetLabel(t, options) {
  const audience = (t.kind === 'level' || t.kind === 'class') ? ` (${[t.includeStudents && 'students', t.includeParents && 'parents'].filter(Boolean).join(' & ')})` : '';
  let name = t.name;
  if (!name && t.kind === 'level') name = options?.levels.find((l) => l.id === t.levelId)?.name;
  if (!name && t.kind === 'class') name = options?.classes.find((c) => c.id === t.classId)?.name;
  if (!name && t.kind === 'role') name = ROLE_LABELS[t.userRole];
  if (t.kind === 'student' && t.includeParents) return `${name ?? 'Student'} (and parents)`;
  return name ? `${NOTICE_TARGET_LABELS[t.kind]}: ${name}${audience}` : NOTICE_TARGET_LABELS[t.kind];
}

/**
 * Chooses who receives a notice: whole groups, grades, classes and individual
 * people, only from what this user may send to (options.access.targetKinds;
 * the API checks it again). Shows how many accounts the choice reaches.
 */
export default function RecipientsEditor({ targets, onChange, options, error }) {
  const kinds = new Set(options.access.targetKinds);
  const [levelId, setLevelId] = useState('');
  const [classId, setClassId] = useState('');
  const [groupAudience, setGroupAudience] = useState({ includeStudents: true, includeParents: true });
  const people = PEOPLE.filter((p) => kinds.has(p.value));
  const [personKind, setPersonKind] = useState(people[0]?.value ?? 'student');
  const roles = options.roles ?? [];
  const [role, setRole] = useState('');
  const [preview, setPreview] = useState({ loading: false, data: null, error: null });

  const add = (t) => {
    if (targets.some((x) => sameTarget(x, t))) return;
    onChange([...targets, t]);
  };
  const remove = (t) => onChange(targets.filter((x) => !sameTarget(x, t)));
  const toggleGroup = (kind) => (targets.some((t) => t.kind === kind) ? remove({ kind }) : add({ kind }));

  // How many people the choice reaches (the API resolves it).
  const key = JSON.stringify(targets.map(({ name, ...t }) => t));
  const debouncedKey = useDebounced(key, 400);
  useEffect(() => {
    const list = JSON.parse(debouncedKey);
    if (!list.length) {
      setPreview({ loading: false, data: null, error: null });
      return undefined;
    }
    let live = true;
    setPreview((p) => ({ ...p, loading: true }));
    noticeService.previewRecipients(list).then(
      (data) => live && setPreview({ loading: false, data, error: null }),
      (err) => live && setPreview({ loading: false, data: null, error: err.message }),
    );
    return () => { live = false; };
  }, [debouncedKey]);

  const audienceBoxes = (
    <div className={styles.audience}>
      <Checkbox label="Students" checked={groupAudience.includeStudents} onChange={(e) => setGroupAudience((a) => ({ ...a, includeStudents: e.target.checked }))} />
      <Checkbox label="Their parents" checked={groupAudience.includeParents} onChange={(e) => setGroupAudience((a) => ({ ...a, includeParents: e.target.checked }))} />
    </div>
  );
  const audienceOk = groupAudience.includeStudents || groupAudience.includeParents;

  return (
    <div className={styles.wrap}>
      {GROUPS.some((g) => kinds.has(g)) && (
        <fieldset className={styles.section}>
          <legend className={styles.legend}>Groups</legend>
          <div className={styles.chips}>
            {GROUPS.filter((g) => kinds.has(g)).map((g) => {
              const on = targets.some((t) => t.kind === g);
              return (
                <button key={g} type="button" className={cx(styles.chip, on && styles.chipOn)} aria-pressed={on} onClick={() => toggleGroup(g)}>
                  <Users size={14} aria-hidden="true" /> {NOTICE_TARGET_LABELS[g]}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {(kinds.has('level') || kinds.has('class')) && (
        <fieldset className={styles.section}>
          <legend className={styles.legend}>Grades and classes</legend>
          {audienceBoxes}
          <div className={styles.addRow}>
            {kinds.has('level') && (
              <>
                <Select label="Grade" placeholder="Choose a grade" value={levelId} onChange={(e) => setLevelId(e.target.value)} options={options.levels.map((l) => ({ value: String(l.id), label: l.name }))} />
                <Button icon={Plus} disabled={!levelId || !audienceOk} onClick={() => { add({ kind: 'level', levelId: Number(levelId), ...groupAudience }); setLevelId(''); }}>Add grade</Button>
              </>
            )}
          </div>
          {kinds.has('class') && <div className={styles.addRow}>
            <Select label="Class" placeholder={options.classes.length ? 'Choose a class' : 'No classes'} value={classId} onChange={(e) => setClassId(e.target.value)} options={options.classes.map((c) => ({ value: c.id, label: c.name }))} disabled={!options.classes.length} />
            <Button icon={Plus} disabled={!classId || !audienceOk} onClick={() => { add({ kind: 'class', classId, ...groupAudience }); setClassId(''); }}>Add class</Button>
          </div>}
          {!options.access.isAdmin && <p className={styles.hint}>You can send to the classes you teach this year.</p>}
        </fieldset>
      )}

      {kinds.has('role') && roles.length > 0 && (
        <fieldset className={styles.section}>
          <legend className={styles.legend}>By role</legend>
          <div className={styles.addRow}>
            <Select label="Role" placeholder="Choose a role" value={role} onChange={(e) => setRole(e.target.value)} options={roles} />
            <Button icon={Plus} disabled={!role} onClick={() => { add({ kind: 'role', userRole: role }); setRole(''); }}>Add everyone with this role</Button>
          </div>
          <p className={styles.hint}>E.g. only Principals, or only Bursars. Exactly that role: choose Head of Department as well as Teacher to include both.</p>
        </fieldset>
      )}

      {people.length > 0 && (
        <fieldset className={styles.section}>
          <legend className={styles.legend}>Specific people</legend>
          {people.length > 1 && <SegmentedControl label="Find" hideLabel size="sm" options={people} value={personKind} onChange={setPersonKind} />}
          {personKind === 'user' && <p className={styles.hint}>Search any sign-in account by name, username or email{options.access.isAdmin ? '' : ' (the accounts you may send to)'}.</p>}
          <PersonSearch key={personKind} kind={personKind} roles={roles} onPick={add} />
        </fieldset>
      )}

      <div className={styles.section} aria-live="polite">
        <span className={styles.legend}>Chosen recipients</span>
        {targets.length ? (
          <ul className={styles.chosen}>
            {targets.map((t) => (
              <li key={JSON.stringify([t.kind, ...ID_FIELDS.map((f) => t[f])])}>
                <span>{targetLabel(t, options)}</span>
                <button type="button" onClick={() => remove(t)} aria-label={`Remove ${targetLabel(t, options)}`}><X size={14} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.hint}>Nobody yet. Only the people you choose will see this notice.</p>
        )}
        {error && <p className={styles.error}>{error}</p>}
        {targets.length > 0 && (
          <div className={styles.reach}>
            {preview.loading && !preview.data && <span>Counting recipients…</span>}
            {preview.error && <span className={styles.error}>{preview.error}</span>}
            {preview.data && (
              <>
                <strong>{preview.data.total.toLocaleString()} {preview.data.total === 1 ? 'person' : 'people'} will receive it</strong>
                {preview.data.byRole.length > 0 && <span>{preview.data.byRole.map((r) => `${r.count} ${(ROLE_LABELS[r.role] ?? r.label).toLowerCase()}${r.count === 1 ? '' : 's'}`).join(', ')}</span>}
                {(preview.data.noAccount.students > 0 || preview.data.noAccount.parents > 0) && (
                  <span className={styles.warn}>
                    Without a sign-in account (they won't see it): {[preview.data.noAccount.students && `${preview.data.noAccount.students} student${preview.data.noAccount.students === 1 ? '' : 's'}`, preview.data.noAccount.parents && `${preview.data.noAccount.parents} parent${preview.data.noAccount.parents === 1 ? '' : 's'}`].filter(Boolean).join(', ')}
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PersonSearch({ kind, roles, onPick }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ loading: false, results: [], error: null });
  const [withParents, setWithParents] = useState(false);
  const debounced = useDebounced(q, 250);
  const id = useId();
  const box = useRef(null);

  useEffect(() => {
    if (debounced.trim().length < 2) { setState({ loading: false, results: [], error: null }); return undefined; }
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    noticeService.searchRecipients(kind, debounced.trim(), kind === 'user' ? role || null : null).then(
      (results) => live && setState({ loading: false, results, error: null }),
      (err) => live && setState({ loading: false, results: [], error: err.message }),
    );
    return () => { live = false; };
  }, [debounced, kind, role]);

  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const field = { student: 'studentId', guardian: 'guardianId', staff_member: 'staffId', user: 'userId' }[kind];
  const placeholder = { student: 'Student name or admission number', guardian: 'Parent name, phone or email', staff_member: 'Staff member name', user: 'Name, username or email' }[kind];
  return (
    <div className={styles.search} ref={box}>
      <div className={styles.searchBox}>
        <Search size={15} aria-hidden="true" />
        <input
          role="combobox"
          aria-label={placeholder}
          aria-expanded={open && state.results.length > 0}
          aria-controls={id}
          placeholder={placeholder}
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        />
      </div>
      {kind === 'user' && roles.length > 1 && (
        <Select label="Role" hideLabel placeholder="Any role" value={role} onChange={(e) => setRole(e.target.value)} options={roles} />
      )}
      {kind === 'student' && <Checkbox label="Also send to their parents" checked={withParents} onChange={(e) => setWithParents(e.target.checked)} />}
      {open && q.trim().length >= 2 && (
        <ul id={id} role="listbox" className={styles.results}>
          {state.loading && !state.results.length && <li className={styles.hint}>Searching…</li>}
          {state.error && <li className={styles.error}>{state.error}</li>}
          {!state.loading && !state.error && !state.results.length && <li className={styles.hint}>Nobody found.</li>}
          {state.results.map((r) => (
            <li key={r.id} role="option" aria-selected="false">
              <button
                type="button"
                onClick={() => {
                  onPick({ kind, [field]: r.id, name: r.label, includeStudents: true, includeParents: kind === 'student' ? withParents : true });
                  setQ('');
                  setOpen(false);
                }}
              >
                <strong>{r.label}</strong>
                <span className={styles.hint}>{r.sub}{!r.hasAccount ? ' · no sign-in account' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
