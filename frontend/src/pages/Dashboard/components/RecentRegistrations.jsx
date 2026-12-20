import { Link } from 'react-router';
import { UserPlus } from 'lucide-react';
import { formatShortDate } from '../../../utils/format.js';
import Avatar from '../../../components/common/Avatar.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

const COLUMNS = [
  {
    key: 'name',
    header: 'Student',
    primary: true,
    render: (r) => (
      <Link to={r.to ?? '/students'} className={styles.person}>
        <Avatar person={{ name: r.name }} src={r.photoUrl ?? null} size={28} />
        <span>
          <span className={styles.personName}>{r.name}</span>
          <span className={styles.personMeta}>{r.admissionNo}</span>
        </span>
      </Link>
    ),
  },
  { key: 'className', header: 'Class' },
  { key: 'guardian', header: 'Guardian' },
  { key: 'date', header: 'Registered', align: 'right', render: (r) => formatShortDate(r.date) },
];

export default function RecentRegistrations({ data, loading, error, onRetry }) {
  return (
    <Panel title="Recent registrations" subtitle="Newest students enrolled" icon={UserPlus} moduleKey="students" loading={loading} error={error} onRetry={onRetry}>
      <DataTable columns={COLUMNS} rows={data?.items} caption="Recent student registrations" empty="No new students yet." />
    </Panel>
  );
}
