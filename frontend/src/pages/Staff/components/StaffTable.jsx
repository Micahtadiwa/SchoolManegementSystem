import { Link, useNavigate } from 'react-router';
import { Archive, ArchiveRestore, Eye, KeyRound, MoreHorizontal, Pencil } from 'lucide-react';
import { STAFF_TYPE_LABELS, staffFullName } from '@smc/shared';
import Avatar from '../../../components/common/Avatar.jsx';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import Dropdown, { DropdownDivider, DropdownItem } from '../../../components/common/Dropdown.jsx';
import EmploymentStatusBadge from './EmploymentStatusBadge.jsx';
import styles from './StaffTable.module.css';

/** Photo, name and staff number, linking to the profile. */
export function StaffPerson({ staff, size = 34, meta }) {
  return (
    <Link to={`/teachers/${staff.id}`} className={styles.person}>
      <Avatar person={staff} src={staff.photoUrl ?? null} size={size} />
      <span className={styles.personText}>
        <strong>{[staff.title, staffFullName(staff)].filter(Boolean).join(' ')}</strong>
        <span>{meta ?? staff.staffNumber}</span>
      </span>
    </Link>
  );
}

/**
 * The staff directory table: photo, staff number, name, type, department,
 * job title, contacts, status and actions. `onArchive(staff)` / `onRestore(staff)`.
 * `columns` can drop columns by key (e.g. ['staffType'] on the support-staff page).
 */
export default function StaffTable({ rows, onArchive, onRestore, hideColumns = [], empty = 'No staff match these filters.', caption = 'Staff' }) {
  const navigate = useNavigate();
  const columns = [
    { key: 'name', header: 'Staff member', primary: true, render: (s) => <StaffPerson staff={s} /> },
    { key: 'staffType', header: 'Type', render: (s) => <Badge tone={s.staffType === 'teaching' ? 'primary' : 'neutral'}>{STAFF_TYPE_LABELS[s.staffType]}</Badge> },
    { key: 'department', header: 'Department', render: (s) => s.department?.name ?? <span className={styles.muted}>None</span> },
    { key: 'jobTitle', header: 'Job title', render: (s) => s.jobTitle },
    {
      key: 'contact',
      header: 'Contact',
      render: (s) => (
        <span className={styles.personText}>
          {s.phone ? <a href={`tel:${s.phone}`} className={styles.link}>{s.phone}</a> : <span className={styles.muted}>No phone</span>}
          {s.email && <a href={`mailto:${s.email}`} className={styles.small}>{s.email}</a>}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (s) => <EmploymentStatusBadge status={s.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      render: (s) => (
        <Dropdown
          label={`Actions for ${staffFullName(s)}`}
          width={200}
          trigger={(props) => <Button size="sm" variant="ghost" iconOnly icon={MoreHorizontal} aria-label={`Actions for ${staffFullName(s)}`} {...props} />}
        >
          {({ close }) => (
            <>
              <DropdownItem icon={Eye} onClick={() => navigate(`/teachers/${s.id}`)}>View profile</DropdownItem>
              <DropdownItem icon={Pencil} onClick={() => navigate(`/teachers/${s.id}/edit`)}>Edit details</DropdownItem>
              <DropdownItem icon={KeyRound} onClick={() => navigate(`/teachers/${s.id}`, { state: { tab: 'account' } })}>Sign-in account</DropdownItem>
              <DropdownDivider />
              {s.archivedAt ? (
                <DropdownItem icon={ArchiveRestore} onClick={() => { close(); onRestore?.(s); }}>Restore</DropdownItem>
              ) : (
                <DropdownItem icon={Archive} tone="danger" onClick={() => { close(); onArchive?.(s); }}>Archive</DropdownItem>
              )}
            </>
          )}
        </Dropdown>
      ),
    },
  ].filter((c) => !hideColumns.includes(c.key));
  return <DataTable columns={columns} rows={rows} caption={caption} empty={empty} />;
}
