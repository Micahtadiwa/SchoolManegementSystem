import { useNavigate } from 'react-router';
import { ChevronDown, KeyRound, LogOut } from 'lucide-react';
import { fullName } from '../../utils/format.js';
import Avatar from '../common/Avatar.jsx';
import Dropdown, { DropdownDivider, DropdownItem } from '../common/Dropdown.jsx';
import styles from './ProfileMenu.module.css';

/**
 * Signed-in person's menu. Generic so both the school app and the platform
 * console can use it: `person` ({ firstName, lastName }), `account` (username
 * or email), `roleLabel`, optional `context` line (e.g. the school name),
 * `changePasswordPath` and `onLogout`.
 */
export default function ProfileMenu({ person, account, roleLabel, context, changePasswordPath, onLogout }) {
  const navigate = useNavigate();
  const name = fullName(person);
  const user = person;

  return (
    <Dropdown
      label="Profile menu"
      width={260}
      trigger={({ open, ...props }) => (
        <button type="button" className={styles.trigger} data-open={open || undefined} {...props}>
          <Avatar person={user} size={36} />
          <span className={styles.meta}>
            <span className={styles.name}>{name}</span>
            <span className={styles.role}>{roleLabel}</span>
          </span>
          <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
          <span className="sr-only">Open profile menu</span>
        </button>
      )}
    >
      {({ close }) => (
        <>
          <div className={styles.header}>
            <Avatar person={user} size={42} />
            <div className={styles.headerText}>
              <strong>{name}</strong>
              <span>{account}</span>
              {context && <span>{context}</span>}
              <span className={styles.rolePill}>{roleLabel}</span>
            </div>
          </div>
          <DropdownDivider />
          {changePasswordPath && (
            <DropdownItem
              icon={KeyRound}
              onClick={() => {
                close();
                navigate(changePasswordPath);
              }}
            >
              Change password
            </DropdownItem>
          )}
          <DropdownItem icon={LogOut} tone="danger" onClick={onLogout}>
            Log out
          </DropdownItem>
        </>
      )}
    </Dropdown>
  );
}
