import { Link, useNavigate } from 'react-router';
import { Eye, Link2, MoreHorizontal, Pencil, Power, UserPlus } from 'lucide-react';
import { guardianDisplayName, guardianFullName } from '@smc/shared';
import Avatar from '../../../components/common/Avatar.jsx';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import DataTable from '../../../components/common/DataTable.jsx';
import Dropdown, { DropdownDivider, DropdownItem } from '../../../components/common/Dropdown.jsx';
import AccountStatusBadge from './AccountStatusBadge.jsx';
import styles from './GuardianTable.module.css';

/** Initials, name and national ID, linking to the guardian's profile. */
export function GuardianPerson({ guardian, meta, size = 34 }) {
  return (
    <Link to={`/parents/${guardian.id}`} className={styles.person}>
      <Avatar person={guardian} size={size} />
      <span className={styles.personText}>
        <strong>{guardianDisplayName(guardian)}</strong>
        {(meta ?? guardian.nationalId) && <span>{meta ?? `ID ${guardian.nationalId}`}</span>}
      </span>
    </Link>
  );
}

function Children({ children }) {
  if (!children.length) return <span className={styles.muted}>None linked</span>;
  const shown = children.slice(0, 2);
  return (
    <span className={styles.children}>
      {shown.map((c) => (
        <span key={c.id} className={styles.child}>
          <Link to={`/students/${c.id}`} className={styles.link}>{c.name}</Link>
          <span className={styles.small}>{c.relationship}{c.isPrimary ? ' · primary' : ''}</span>
        </span>
      ))}
      {children.length > shown.length && <Badge tone="neutral">+{children.length - shown.length} more</Badge>}
    </span>
  );
}

/**
 * Guardians table: name, phone, email, occupation, linked children, account
 * status and actions. Managing actions appear only when `canManage`;
 * `onDeactivate(guardian)` switches a parent account off (after confirming).
 */
export default function GuardianTable({ rows, canManage, onDeactivate, empty = 'No guardians match this search.' }) {
  const navigate = useNavigate();
  const columns = [
    { key: 'name', header: 'Guardian', primary: true, render: (g) => <GuardianPerson guardian={g} /> },
    {
      key: 'phone',
      header: 'Phone',
      render: (g) => (
        <span className={styles.personText}>
          <a href={`tel:${g.phone}`} className={styles.link}>{g.phone}</a>
          {g.altPhone && <a href={`tel:${g.altPhone}`} className={styles.small}>{g.altPhone}</a>}
        </span>
      ),
    },
    { key: 'email', header: 'Email', render: (g) => (g.email ? <a href={`mailto:${g.email}`} className={styles.email}>{g.email}</a> : <span className={styles.muted}>—</span>) },
    { key: 'occupation', header: 'Occupation', render: (g) => g.occupation ?? <span className={styles.muted}>—</span> },
    { key: 'children', header: 'Linked children', render: (g) => <Children children={g.children} /> },
    { key: 'account', header: 'Parent account', render: (g) => <AccountStatusBadge account={g.account} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      render: (g) => (
        <Dropdown
          label={`Actions for ${guardianFullName(g)}`}
          width={230}
          trigger={(props) => <Button size="sm" variant="ghost" iconOnly icon={MoreHorizontal} aria-label={`Actions for ${guardianFullName(g)}`} {...props} />}
        >
          {({ close }) => (
            <>
              <DropdownItem icon={Eye} onClick={() => navigate(`/parents/${g.id}`)}>View details</DropdownItem>
              {canManage && (
                <>
                  <DropdownItem icon={Pencil} onClick={() => navigate(`/parents/${g.id}/edit`)}>Edit guardian</DropdownItem>
                  <DropdownItem icon={Link2} onClick={() => navigate(`/parents/${g.id}`, { state: { open: 'link' } })}>Manage linked students</DropdownItem>
                  {!g.account && (
                    <DropdownItem icon={UserPlus} onClick={() => navigate(`/parents/${g.id}`, { state: { open: 'account' } })}>Create parent account</DropdownItem>
                  )}
                  {g.account?.isActive && (
                    <>
                      <DropdownDivider />
                      <DropdownItem icon={Power} tone="danger" onClick={() => { close(); onDeactivate?.(g); }}>Deactivate account</DropdownItem>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </Dropdown>
      ),
    },
  ];
  return <DataTable columns={columns} rows={rows} caption="Parents and guardians" empty={empty} />;
}
