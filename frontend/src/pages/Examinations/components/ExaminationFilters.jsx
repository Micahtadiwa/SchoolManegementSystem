import { Search } from 'lucide-react';
import { EXAM_STATUSES, EXAM_STATUS_LABELS, EXAM_TYPES, EXAM_TYPE_LABELS } from '@smc/shared';
import Card from '../../../components/common/Card.jsx';
import Input from '../../../components/common/Input.jsx';
import Select from '../../../components/common/Select.jsx';
import { termOptions, yearOptions } from '../useExamOptions.js';
import styles from './ExaminationFilters.module.css';

/**
 * Search filters (year, term, type, grade, subject, status, name) kept in the URL.
 * f: current values; setF(changes); options: from /exams/options.
 */
export default function ExaminationFilters({ f, setF, options, showYearAll = true }) {
  const years = options?.years ?? [];
  const year = years.find((y) => y.id === f.year);
  return (
    <Card>
      <div className={styles.filters}>
        <Input label="Search" icon={Search} placeholder="Examination name" value={f.q} onChange={(e) => setF({ q: e.target.value, page: '' })} />
        <Select label="Academic year" value={f.year} options={[...(showYearAll ? [{ value: '', label: 'All years' }] : []), ...yearOptions(years)]} onChange={(e) => setF({ year: e.target.value, term: '', page: '' })} />
        <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, page: '' })} disabled={!year} />
        <Select label="Type" value={f.type} options={[{ value: '', label: 'All types' }, ...EXAM_TYPES.map((t) => ({ value: t, label: EXAM_TYPE_LABELS[t] }))]} onChange={(e) => setF({ type: e.target.value, page: '' })} />
        <Select label="Grade" value={f.level} options={[{ value: '', label: 'All grades' }, ...(options?.levels ?? []).map((l) => ({ value: String(l.id), label: l.name }))]} onChange={(e) => setF({ level: e.target.value, page: '' })} />
        <Select label="Subject" value={f.subject} options={[{ value: '', label: 'All subjects' }, ...(options?.subjects ?? []).map((s) => ({ value: s.id, label: s.name }))]} onChange={(e) => setF({ subject: e.target.value, page: '' })} />
        <Select label="Status" value={f.status} options={[{ value: '', label: 'Any status' }, ...EXAM_STATUSES.map((s) => ({ value: s, label: EXAM_STATUS_LABELS[s] }))]} onChange={(e) => setF({ status: e.target.value, page: '' })} />
      </div>
    </Card>
  );
}
