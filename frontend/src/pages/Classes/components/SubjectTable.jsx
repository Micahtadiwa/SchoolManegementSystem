import { SUBJECT_PHASE_LABELS } from '@smc/shared';
import Badge from '../../../components/common/Badge.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import page from '../Classes.module.css';

/** Subjects with their phase, the grades that take them in the year, teaching coverage and status. */
export default function SubjectTable({ subjects, empty = 'No subjects yet.', actions }) {
  const columns = [
    { key: 'name', header: 'Subject', primary: true, render: (s) => <span className={page.rowMain}><strong>{s.name}</strong><span className={page.small}>{s.code}</span></span> },
    { key: 'phase', header: 'Taught in', render: (s) => SUBJECT_PHASE_LABELS[s.phase ?? 'both'] },
    {
      key: 'levels',
      header: 'Grades this year',
      render: (s) =>
        s.levels.length ? (
          <span className={page.chips}>
            {s.levels.map((l) => <Badge key={l.levelId} tone={l.isCompulsory ? 'primary' : 'neutral'}>{l.name}{l.isCompulsory ? '' : ' (opt.)'}</Badge>)}
          </span>
        ) : <span className={page.small}>None</span>,
    },
    { key: 'classes', header: 'Classes taught', align: 'right', render: (s) => <span className={page.num}>{s.classesTaught}</span> },
    { key: 'teachers', header: 'Teachers', align: 'right', render: (s) => <span className={page.num}>{s.teachers}</span> },
    { key: 'status', header: 'Status', render: (s) => (s.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge>Inactive</Badge>) },
    ...(actions ? [{ key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', render: actions }] : []),
  ];
  return <DataTable columns={columns} rows={subjects} caption="Subjects" empty={empty} />;
}
