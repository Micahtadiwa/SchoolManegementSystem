import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Layers, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import {
  ATTENDANCE_TAKERS,
  ATTENDANCE_TAKER_LABELS,
  TEACHING_MODELS,
  TEACHING_MODEL_DESCRIPTIONS,
  TEACHING_MODEL_LABELS,
  TEACHING_MODEL_SHORT,
} from '@smc/shared';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import Switch from '../../../components/common/Switch.jsx';
import { useAsync } from '../../../hooks/useAsync.js';
import { academicService } from '../../../services/academicService.js';
import { cx } from '../../../utils/cx.js';
import s from './sections.module.css';
import a from './AcademicStructure.module.css';

/**
 * Settings → Academic structure. The school-wide part (default teaching model
 * and rules) is saved with the rest of Settings; the per-class models have
 * their own Save, because they belong to the classes of one academic year.
 * The model is guidance: assignments decide who teaches what and who may do
 * what, whatever the model.
 */
export default function AcademicStructureSection({ form, update }) {
  const t = form.teaching;
  return (
    <div className={s.section}>
      <Card title="Default teaching model" subtitle="How most of your classes are taught. Each class can use its own model below." icon={BookOpen}>
        <div className={a.models} role="radiogroup" aria-label="Default teaching model">
          {TEACHING_MODELS.map((m) => (
            <label key={m} className={cx(a.model, t.model === m && a.modelOn)}>
              <input type="radio" name="teaching-model" value={m} checked={t.model === m} onChange={() => update('teaching.model', m)} className={a.radio} />
              <span className={a.modelName}>{TEACHING_MODEL_LABELS[m]}</span>
              <span className={a.modelText}>{TEACHING_MODEL_DESCRIPTIONS[m]}</span>
            </label>
          ))}
        </div>
        <p className={cx(s.note, s.spaced)}>
          The model changes the guidance you see when assigning teachers. It never limits who can be assigned: a class teacher can teach any subjects, and specialists can teach in any class.
          Being a class teacher never lets someone enter marks for subjects they don't teach.
        </p>
      </Card>

      <Card title="Teaching rules" subtitle="Apply to every class" icon={SlidersHorizontal}>
        <div className={s.switches}>
          <Switch
            label="Several teachers can share a subject in one class"
            hint="E.g. two teachers splitting Science in Form 2A. Each of them can enter its marks. Off = one teacher per subject in a class."
            checked={t.allowCoTeachers}
            onChange={(v) => update('teaching.allowCoTeachers', v)}
          />
          <Switch
            label="Timetable lessons must follow teaching assignments"
            hint="A lesson's teacher must be assigned to that subject in that class. Off = only a warning."
            checked={t.timetableUsesAssignments}
            onChange={(v) => update('teaching.timetableUsesAssignments', v)}
          />
          <Select
            label="Who takes attendance"
            hint="Attendance is taken once per class per day. Administrators can always take it."
            options={ATTENDANCE_TAKERS.map((k) => ({ value: k, label: ATTENDANCE_TAKER_LABELS[k] }))}
            value={t.attendanceTakers}
            onChange={(e) => update('teaching.attendanceTakers', e.target.value)}
          />
        </div>
      </Card>

      <ClassModels defaultModel={t.model} />
    </div>
  );
}

/** Per-class teaching models for one academic year, saved on their own. */
function ClassModels({ defaultModel }) {
  const [yearId, setYearId] = useState('');
  const data = useAsync(() => academicService.teachingStructure(yearId || null), yearId);
  const years = useAsync(() => academicService.years(), '');
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  const classes = data.data?.classes ?? [];
  useEffect(() => { setDraft({}); }, [data.data]);

  const value = (c) => (c.id in draft ? draft[c.id] : c.teachingModel ?? '');
  const changed = useMemo(() => classes.filter((c) => c.id in draft && (draft[c.id] || null) !== (c.teachingModel ?? null)), [classes, draft]);
  const canManage = data.data?.canManage;

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await academicService.setTeachingModels(changed.map((c) => ({ classId: c.id, teachingModel: draft[c.id] || null })));
      setStatus({ type: 'success', text: `Saved ${res.changed} class${res.changed === 1 ? '' : 'es'}.` });
      data.reload();
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const options = [
    { value: '', label: `School default (${TEACHING_MODEL_SHORT[defaultModel]})` },
    ...TEACHING_MODELS.map((m) => ({ value: m, label: TEACHING_MODEL_SHORT[m] })),
  ];
  const columns = [
    { key: 'name', header: 'Class', primary: true, render: (c) => <span><Link to={`/classes/${c.id}?tab=teachers`}>{c.name}</Link><span className={a.sub}>{c.level.name}</span></span> },
    { key: 'classTeacher', header: 'Class teacher', render: (c) => c.classTeacher?.name ?? <span className={a.warn}>None yet</span> },
    {
      key: 'how',
      header: 'Currently',
      render: (c) => (
        <span className={a.sub}>
          {c.subjects.length === 0 ? 'No subjects yet'
            : `${c.subjectTeachers} teacher${c.subjectTeachers === 1 ? '' : 's'} for ${c.subjects.length} subject${c.subjects.length === 1 ? '' : 's'}`}
          {c.classTeacher && c.classTeacherSubjects > 0 ? ` · class teacher takes ${c.classTeacherSubjects}` : ''}
          {c.unassigned ? ` · ${c.unassigned} unassigned` : ''}
        </span>
      ),
    },
    {
      key: 'model',
      header: 'Teaching model',
      render: (c) => (
        <Select
          label={`Teaching model of ${c.name}`}
          hideLabel
          options={options}
          value={value(c)}
          disabled={!canManage || saving}
          onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))}
        />
      ),
    },
  ];

  const yearOptions = (years.data ?? []).map((y) => ({ value: y.id, label: `${y.name}${y.isCurrent ? ' (active)' : ''}${y.archivedAt ? ' · archived' : ''}` }));

  return (
    <Card
      title="Teaching model of each class"
      subtitle="Classes come from Classes & Subjects. Leave a class on the school default unless it is taught differently."
      icon={Layers}
      actions={yearOptions.length > 1 && (
        <Select label="Academic year" hideLabel options={yearOptions} value={yearId || data.data?.year?.id || ''} onChange={(e) => setYearId(e.target.value)} />
      )}
    >
      {status && <Notification type={status.type} onClose={() => setStatus(null)}>{status.text}</Notification>}
      {data.loading && !data.data ? <LoadingSpinner block label="Loading classes…" /> : data.error ? (
        <Notification type="error" title="Could not load classes">{data.error.message} <Button size="sm" icon={RotateCcw} onClick={data.reload}>Try again</Button></Notification>
      ) : !classes.length ? (
        <p className={s.note}>No classes in {data.data?.year?.name ?? 'this year'} yet. Add them under <Link to="/classes/list">Classes &amp; Subjects → Classes</Link>.</p>
      ) : (
        <>
          <DataTable columns={columns} rows={classes} caption="Teaching model of each class" />
          <div className={a.footer}>
            <p className={s.note}>
              {data.data.summary.withoutClassTeacher ? `${data.data.summary.withoutClassTeacher} class${data.data.summary.withoutClassTeacher === 1 ? ' has' : 'es have'} no class teacher. ` : ''}
              Assign teachers under <Link to="/classes/teaching">Classes → Teaching structure</Link>.
            </p>
            {canManage && (
              <Button variant="primary" icon={Save} disabled={!changed.length} loading={saving} onClick={save}>
                Save class models{changed.length ? ` (${changed.length})` : ''}
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
