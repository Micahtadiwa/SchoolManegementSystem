import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { EXAM_TYPES, EXAM_TYPE_LABELS, RESULTS_STATUSES, RESULTS_STATUS_LABELS, RESULTS_STATUS_TONES } from '@smc/shared';
import { resultsService } from '../../services/resultsService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import { dateLabel, termOptions, useResultsOptions, useUrlFilters, yearOptions } from './useResults.js';
import styles from './Results.module.css';

/** Examinations with their results status (Draft → Open for marks → Completed → Published). */
export default function ResultsExamsPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'status']);
  const opts = useResultsOptions(f.year);
  const o = opts.data;
  const [creating, setCreating] = useState(false);
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const rows = (o?.exams ?? []).filter((e) => (!f.term || e.term.id === f.term) && (!f.status || e.resultsStatus === f.status));

  return (
    <ResultsPageFrame
      title="Results by examination"
      description="Open an examination for marks, check what is missing, finalise and publish the results."
      actions={o?.canManage && year && !year.archivedAt && <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>Quick assessment</Button>}
    >
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={f.year || o.yearId || ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '' })} />
          <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value })} />
          <Select label="Results status" value={f.status} placeholder="Any status" options={RESULTS_STATUSES.map((s) => ({ value: s, label: RESULTS_STATUS_LABELS[s] }))} onChange={(e) => setF({ status: e.target.value })} />
        </div>
      )}
      {opts.loading && !o ? (
        <LoadingSpinner block label="Loading examinations…" />
      ) : opts.error ? (
        <Notification type="error" title="Examinations could not be loaded">{opts.error.message}</Notification>
      ) : !rows.length ? (
        <EmptyState icon={ClipboardList} title="No examinations here">
          Examinations are planned in the Examinations module. {o?.canManage && 'For a quick test with no timetable, use “Quick assessment”.'}
        </EmptyState>
      ) : (
        <Card padded={false}>
          <DataTable
            columns={[
              { key: 'name', header: 'Examination', primary: true, render: (e) => <span className={styles.cellMain}><Button variant="ghost" size="sm" to={`/results/exams/${e.id}`}>{e.name}</Button><span className={styles.small}>{e.typeLabel} · {e.term.name}</span></span> },
              { key: 'dates', header: 'Dates', render: (e) => (e.startDate === e.endDate ? dateLabel(e.startDate) : `${dateLabel(e.startDate)} – ${dateLabel(e.endDate)}`) },
              { key: 'papers', header: 'Papers', align: 'right', render: (e) => e.papers.length },
              { key: 'classes', header: 'Classes', align: 'right', render: (e) => e.classIds.length },
              { key: 'status', header: 'Results', render: (e) => <span className={styles.badges}><Badge tone={RESULTS_STATUS_TONES[e.resultsStatus]} dot>{e.resultsStatusLabel}</Badge>{e.archived && <Badge>Archived</Badge>}</span> },
              { key: 'go', header: '', render: (e) => <Button size="sm" variant="secondary" to={`/results/exams/${e.id}`}>Open</Button> },
            ]}
            rows={rows}
          />
        </Card>
      )}
      {creating && o && <AssessmentModal options={o} year={year} onClose={() => setCreating(false)} />}
    </ResultsPageFrame>
  );
}

/** Creates an examination with one paper per subject (per grade of the chosen classes), open for marks at once. */
function AssessmentModal({ options, year, onClose }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', type: 'weekly_test', termId: year.terms.find((t) => t.isCurrent)?.id ?? year.terms[0]?.id ?? '', date: '', classIds: [], subjects: [{ subjectId: '', maxMark: '100' }] });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((s) => ({ ...s, [k]: v }));
  const chosenPhases = new Set(options.classes.filter((c) => form.classIds.includes(c.id)).map((c) => c.phase));
  const subjects = options.subjects.filter((s) => s.isActive && (!chosenPhases.size || !s.phase || chosenPhases.has(s.phase)));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const res = await resultsService.createAssessment({
        name: form.name, type: form.type, termId: form.termId, date: form.date, classIds: form.classIds,
        subjects: form.subjects.filter((s) => s.subjectId).map((s) => ({ subjectId: s.subjectId, maxMark: Number(s.maxMark) })),
      });
      navigate(`/results/exams/${res.examId}`);
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Quick assessment"
      description="For tests marked in class with no exam timetable. Creates the examination and its papers, open for marks."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="assessment-form" loading={saving}>Create and open for marks</Button></>}
    >
      <form id="assessment-form" className={styles.stack} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.half}>
          <Input label="Name" required value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder="e.g. Week 6 test" maxLength={120} />
          <Select label="Type" value={form.type} options={EXAM_TYPES.map((t) => ({ value: t, label: EXAM_TYPE_LABELS[t] }))} onChange={(e) => set('type', e.target.value)} />
          <Select label="Term" required value={form.termId} placeholder="Choose a term" options={year.terms.map((t) => ({ value: t.id, label: t.name }))} onChange={(e) => set('termId', e.target.value)} error={errors.termId} />
          <Input label="Date" type="date" required value={form.date} onChange={(e) => set('date', e.target.value)} error={errors.date} />
        </div>
        <fieldset className={styles.stack} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={styles.bandHead}>Classes</legend>
          <div className={styles.checks}>
            {options.classes.filter((c) => !c.archived).map((c) => (
              <Checkbox key={c.id} label={c.name} checked={form.classIds.includes(c.id)} onChange={(e) => set('classIds', e.target.checked ? [...form.classIds, c.id] : form.classIds.filter((x) => x !== c.id))} />
            ))}
          </div>
          {errors.classIds && <span className={styles.rowError}>{errors.classIds}</span>}
        </fieldset>
        <fieldset className={styles.stack} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={styles.bandHead}>Subjects and maximum marks</legend>
          {form.subjects.map((s, i) => (
            <div key={i} className={styles.subjectGrid}>
              <Select label="Subject" value={s.subjectId} placeholder="Choose a subject" options={subjects.map((x) => ({ value: x.id, label: x.name }))} onChange={(e) => set('subjects', form.subjects.map((y, j) => (j === i ? { ...y, subjectId: e.target.value } : y)))} />
              <Input label="Out of" type="number" min="1" max="1000" value={s.maxMark} onChange={(e) => set('subjects', form.subjects.map((y, j) => (j === i ? { ...y, maxMark: e.target.value } : y)))} />
              <Button variant="ghost" size="sm" icon={Trash2} aria-label="Remove subject" disabled={form.subjects.length === 1} onClick={() => set('subjects', form.subjects.filter((_, j) => j !== i))} />
            </div>
          ))}
          {errors.subjects && <span className={styles.rowError}>{errors.subjects}</span>}
          <div><Button variant="secondary" size="sm" icon={Plus} onClick={() => set('subjects', [...form.subjects, { subjectId: '', maxMark: '100' }])}>Add subject</Button></div>
        </fieldset>
      </form>
    </Modal>
  );
}
