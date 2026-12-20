import { Link } from 'react-router';
import Badge from '../../../components/common/Badge.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import { CapacityBar } from './ClassCapacityCard.jsx';
import styles from './ClassTable.module.css';

/** Classes with grade, stream, year, class teacher, enrolment against capacity and status. */
export default function ClassTable({ classes, showYear = true, empty = 'No classes yet.', actions }) {
  const columns = [
    {
      key: 'name',
      header: 'Class',
      primary: true,
      render: (c) => (
        <span className={styles.name}>
          <Link to={`/classes/${c.id}`}>{c.name}</Link>
          {c.room && <span className={styles.muted}>Room {c.room}</span>}
        </span>
      ),
    },
    { key: 'level', header: 'Grade / form', render: (c) => c.level.name },
    { key: 'stream', header: 'Stream', render: (c) => c.stream ?? '—' },
    ...(showYear ? [{ key: 'year', header: 'Year', render: (c) => c.academicYear?.name }] : []),
    {
      key: 'teacher',
      header: 'Class teacher',
      render: (c) => (c.classTeacher ? c.classTeacher.name : <Badge tone="accent">Not assigned</Badge>),
    },
    { key: 'capacity', header: 'Students / capacity', render: (c) => <CapacityBar enrolled={c.enrolled} capacity={c.capacity} compact /> },
    {
      key: 'status',
      header: 'Status',
      render: (c) =>
        c.archivedAt ? <Badge>Archived</Badge> : c.state === 'full' ? <Badge tone="error">Full</Badge> : c.state === 'near' ? <Badge tone="accent">Nearly full</Badge> : <Badge tone="success" dot>Active</Badge>,
    },
    ...(actions ? [{ key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', render: actions }] : []),
  ];
  return <DataTable columns={columns} rows={classes} caption="Classes" empty={empty} />;
}
