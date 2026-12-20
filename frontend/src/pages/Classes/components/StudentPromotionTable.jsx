import { PROMOTION_OUTCOMES, PROMOTION_OUTCOME_LABELS, PROMOTION_STAYING } from '@smc/shared';
import Avatar from '../../../components/common/Avatar.jsx';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Select from '../../../components/common/Select.jsx';
import page from '../Classes.module.css';
import styles from './StudentPromotionTable.module.css';

/** Classes of the next year a student with this outcome may go to. */
export function destinationsFor(outcome, group, targets) {
  if (outcome === 'repeated') return targets.filter((t) => t.levelId === group.class.levelId);
  if (outcome === 'promoted') return targets.filter((t) => t.sortOrder > group.class.sortOrder);
  return [];
}

const classOption = (t) => ({ value: t.id, label: `${t.name} (${t.enrolled}${t.capacity ? `/${t.capacity}` : ''})` });

/**
 * One class of the year being closed: its students with a checkbox, what
 * happens to each (promote, repeat, graduate, transfer, withdraw) and the
 * destination class. Students already processed are shown but locked.
 */
export default function StudentPromotionTable({ group, targets, decisions, onChange, onApplyToSelected }) {
  const open = group.students.filter((s) => !s.processed && !s.alreadyIn);
  const selected = open.filter((s) => decisions[s.id]?.selected);
  const allOn = open.length > 0 && selected.length === open.length;
  const nextName = group.nextLevel?.name;

  return (
    <Card
      title={group.class.name}
      subtitle={`${group.students.length} student${group.students.length === 1 ? '' : 's'} · ${nextName ? `moves up to ${nextName}` : 'last grade: students graduate'}`}
      padded={false}
      actions={
        open.length > 0 && (
          <span className={styles.groupActions}>
            <Checkbox label={`Select all (${open.length})`} checked={allOn} onChange={(e) => open.forEach((s) => onChange(s.id, { selected: e.target.checked }))} />
            {selected.length > 0 && <Badge tone="primary">{selected.length} selected</Badge>}
          </span>
        )
      }
    >
      {selected.length > 1 && (
        <div className={styles.bulk}>
          <span className={page.small}>Apply to the {selected.length} selected:</span>
          {PROMOTION_OUTCOMES.map((o) => <Button key={o} size="sm" variant="ghost" onClick={() => onApplyToSelected(group, o)}>{PROMOTION_OUTCOME_LABELS[o]}</Button>)}
        </div>
      )}
      <div className={styles.scroller}>
        <table className={styles.table}>
          <caption className="sr-only">Students of {group.class.name}</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.check}><span className="sr-only">Select</span></th>
              <th scope="col">Student</th>
              <th scope="col">Outcome</th>
              <th scope="col">Next class</th>
            </tr>
          </thead>
          <tbody>
            {group.students.map((s) => {
              const d = decisions[s.id];
              const locked = Boolean(s.processed || s.alreadyIn);
              const dests = d ? destinationsFor(d.outcome, group, targets) : [];
              const needsClass = d && PROMOTION_STAYING.includes(d.outcome);
              return (
                <tr key={s.id} className={locked ? styles.locked : d?.selected ? styles.selected : undefined}>
                  <td className={styles.check}>
                    {!locked && <Checkbox label={<span className="sr-only">Select {s.name}</span>} checked={Boolean(d?.selected)} onChange={(e) => onChange(s.id, { selected: e.target.checked })} />}
                  </td>
                  <td>
                    <span className={styles.person}>
                      <Avatar person={{ name: s.name }} src={s.photoUrl} size={30} />
                      <span className={page.rowMain}><span>{s.name}</span><span className={page.small}>{s.admissionNumber}</span></span>
                    </span>
                  </td>
                  {locked ? (
                    <td colSpan={2}>
                      {s.processed
                        ? <Badge tone="success">{PROMOTION_OUTCOME_LABELS[s.processed.outcome]}{s.processed.toClass ? ` → ${s.processed.toClass}` : ''}</Badge>
                        : <Badge>Already in {s.alreadyIn} next year</Badge>}
                    </td>
                  ) : (
                    <>
                      <td>
                        <Select
                          label={`Outcome for ${s.name}`}
                          hideLabel
                          value={d.outcome}
                          onChange={(e) => onChange(s.id, { outcome: e.target.value, selected: true })}
                          options={PROMOTION_OUTCOMES.filter((o) => o !== 'promoted' || nextName).map((o) => ({ value: o, label: PROMOTION_OUTCOME_LABELS[o] }))}
                        />
                      </td>
                      <td>
                        {needsClass ? (
                          <Select
                            label={`Next class for ${s.name}`}
                            hideLabel
                            value={d.toClassId ?? ''}
                            onChange={(e) => onChange(s.id, { toClassId: e.target.value || null, selected: true })}
                            placeholder={dests.length ? 'Choose a class…' : 'No class yet: create one'}
                            options={dests.map(classOption)}
                          />
                        ) : <span className={page.small}>Leaves the school (archived)</span>}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
