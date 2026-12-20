import { School } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader.jsx';
import Select from '../../../components/common/Select.jsx';
import { yearLabel } from '../useAcademicOptions.js';
import ClassesNav from './ClassesNav.jsx';
import styles from './ClassesPageFrame.module.css';

/**
 * Header, section links and (optionally) the academic-year picker shared by
 * every Classes & Subjects page. Pass `years` + `yearId` + `onYearChange` to show the picker.
 */
export default function ClassesPageFrame({ title = 'Classes & Subjects', description, actions, years, yearId, onYearChange, children }) {
  const picker = years?.length ? (
    <Select
      label="Academic year"
      hideLabel
      className={styles.year}
      value={yearId ?? ''}
      onChange={(e) => onYearChange(e.target.value)}
      options={years.map((y) => ({ value: y.id, label: yearLabel(y) }))}
    />
  ) : null;
  return (
    <div className={styles.page}>
      <PageHeader
        icon={School}
        title={title}
        description={description ?? 'Academic years, grades, classes and streams, subjects, teacher allocations and promotion.'}
        actions={(picker || actions) && <div className={styles.actions}>{picker}{actions}</div>}
      />
      <ClassesNav />
      {children}
    </div>
  );
}
