import { FilterX, Search } from 'lucide-react';
import { EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_LABELS, STAFF_SORTS, STAFF_STATUSES, STAFF_STATUS_LABELS, STAFF_TYPES, STAFF_TYPE_LABELS } from '@smc/shared';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import Select from '../../../components/common/Select.jsx';
import { departmentOptions } from '../useStaffOptions.js';
import styles from './StaffFilters.module.css';

const SORT_LABELS = { name: 'Name (A–Z)', staffNumber: 'Staff number', recent: 'Newest first' };
const VIEWS = [
  { value: 'false', label: 'Current' },
  { value: 'true', label: 'Former' },
  { value: 'all', label: 'All' },
];

/**
 * Search box and filters for the staff directory.
 * `filters` and `onChange(changes)` come from useStaffFilters; `search` /
 * `onSearch` is the (debounced) search text. `hide` lists filters to leave out.
 */
export default function StaffFilters({ filters, onChange, search, onSearch, options, hide = [], onClear }) {
  const show = (k) => !hide.includes(k);
  const active = ['staffType', 'departmentId', 'status', 'employmentType'].some((k) => show(k) && filters[k]) || filters.archived !== 'false' || search;
  return (
    <div className={styles.toolbar}>
      <div className={styles.searchRow}>
        <Input
          className={styles.search}
          icon={Search}
          type="search"
          aria-label="Search staff"
          placeholder="Search by name, staff number, job title, phone or email"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        <SegmentedControl label="Which staff" hideLabel options={VIEWS} value={filters.archived} onChange={(v) => onChange({ archived: v })} />
      </div>
      <div className={styles.filters}>
        {show('departmentId') && (
          <Select
            aria-label="Department"
            placeholder="All departments"
            options={[...departmentOptions(options?.departments, filters.departmentId), { value: 'none', label: 'No department' }]}
            value={filters.departmentId}
            onChange={(e) => onChange({ departmentId: e.target.value })}
          />
        )}
        {show('staffType') && (
          <Select aria-label="Employee type" placeholder="All employee types" options={STAFF_TYPES.map((t) => ({ value: t, label: STAFF_TYPE_LABELS[t] }))} value={filters.staffType} onChange={(e) => onChange({ staffType: e.target.value })} />
        )}
        {show('status') && (
          <Select aria-label="Employment status" placeholder="Any status" options={STAFF_STATUSES.map((s) => ({ value: s, label: STAFF_STATUS_LABELS[s] }))} value={filters.status} onChange={(e) => onChange({ status: e.target.value })} />
        )}
        {show('employmentType') && (
          <Select aria-label="Employment type" placeholder="Any employment type" options={EMPLOYMENT_TYPES.map((t) => ({ value: t, label: EMPLOYMENT_TYPE_LABELS[t] }))} value={filters.employmentType} onChange={(e) => onChange({ employmentType: e.target.value })} />
        )}
        <Select aria-label="Sort by" options={STAFF_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))} value={filters.sort} onChange={(e) => onChange({ sort: e.target.value })} />
        {active && <Button variant="ghost" icon={FilterX} onClick={onClear}>Clear</Button>}
      </div>
    </div>
  );
}
