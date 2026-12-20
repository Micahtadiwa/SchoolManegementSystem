import { useState } from 'react';
import { Plus, Power, PowerOff, UserCog } from 'lucide-react';
import { ALL_PLATFORM_ROLES, PASSWORD_MIN_LENGTH, PLATFORM_ROLE_LABELS, getPlatformModule } from '@smc/shared';
import { usePlatformAuth } from '../../context/PlatformAuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { platformService } from '../../services/platformService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { fullName, timeAgo } from '../../utils/format.js';
import { getIcon } from '../../utils/icons.js';
import Avatar from '../../components/common/Avatar.jsx';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import Select from '../../components/common/Select.jsx';
import LoadError from './components/LoadError.jsx';
import styles from './Platform.module.css';

const MODULE = getPlatformModule('platform-admins');
const ROLE_OPTIONS = ALL_PLATFORM_ROLES.map((r) => ({ value: r, label: PLATFORM_ROLE_LABELS[r] }));
const ROLE_HELP = {
  super_admin: 'Everything, including plans and platform administrators.',
  admin: 'Reviews registrations and payments; approves, suspends and activates schools.',
};

/**
 * Who can sign in to the platform console, their platform role (what they may
 * do) and whether their account is active. Super administrators only — the
 * API refuses everyone else. The API also stops you deactivating yourself or
 * removing the last active super administrator.
 */
export default function AdminsPage() {
  const { admin: me } = usePlatformAuth();
  const list = useAsync(() => platformService.admins.list(), 'admins');
  const [adding, setAdding] = useState(false);
  const [roleFor, setRoleFor] = useState(null);
  const [toggling, setToggling] = useState(null);
  const [done, setDone] = useState(null);

  const afterChange = (text) => {
    setDone(text);
    list.reload();
  };

  return (
    <div className={styles.page}>
      <PageHeader
        icon={getIcon(MODULE.icon)}
        title={MODULE.title}
        description={MODULE.description}
        actions={<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add administrator</Button>}
      />

      {done && <Notification type="success" onClose={() => setDone(null)}>{done}</Notification>}

      <Card>
        {list.loading && !list.data ? (
          <LoadingSpinner label="Loading administrators…" />
        ) : list.error ? (
          <LoadError error={list.error} onRetry={list.reload} what="administrators" />
        ) : (
          <DataTable
            caption="Platform administrators"
            rows={list.data}
            columns={[
              {
                key: 'name', header: 'Administrator', primary: true,
                render: (a) => (
                  <span className={styles.badges}>
                    <Avatar person={a} size={32} />
                    <span className={styles.cellMain}>
                      <span className={styles.cellTitle}>{fullName(a)}{a.id === me.id && ' (you)'}</span>
                      <span className={styles.cellSub}>{a.email}</span>
                    </span>
                  </span>
                ),
              },
              {
                key: 'role', header: 'Role / permissions',
                render: (a) => (
                  <span className={styles.cellMain}>
                    <Badge tone={a.role === 'super_admin' ? 'primary' : 'neutral'}>{PLATFORM_ROLE_LABELS[a.role]}</Badge>
                    <span className={styles.cellSub}>{ROLE_HELP[a.role]}</span>
                  </span>
                ),
              },
              { key: 'status', header: 'Account', render: (a) => (a.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge>Deactivated</Badge>) },
              { key: 'lastLoginAt', header: 'Last sign-in', render: (a) => (a.lastLoginAt ? timeAgo(a.lastLoginAt) : 'Never') },
              {
                key: 'actions', header: '', align: 'right',
                render: (a) =>
                  a.id === me.id ? null : (
                    <span className={styles.rowActions}>
                      <Button size="sm" variant="ghost" icon={UserCog} onClick={() => setRoleFor(a)}>Role</Button>
                      <Button size="sm" variant="ghost" icon={a.isActive ? PowerOff : Power} onClick={() => setToggling(a)}>
                        {a.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Card>

      {adding && (
        <AddAdminModal
          onClose={() => setAdding(false)}
          onSaved={(a) => {
            setAdding(false);
            afterChange(`${fullName(a)} can now sign in to the platform console.`);
          }}
        />
      )}
      {roleFor && (
        <RoleModal
          admin={roleFor}
          onClose={() => setRoleFor(null)}
          onSaved={(a) => {
            setRoleFor(null);
            afterChange(`${fullName(a)} is now a ${PLATFORM_ROLE_LABELS[a.role].toLowerCase()}. Their current sessions were ended.`);
          }}
        />
      )}
      <ReasonModal
        open={Boolean(toggling)}
        onClose={() => setToggling(null)}
        title={toggling?.isActive ? `Deactivate ${fullName(toggling)}?` : `Activate ${toggling ? fullName(toggling) : ''}?`}
        description={
          toggling?.isActive
            ? 'They are signed out everywhere and can no longer sign in to the platform console.'
            : 'They will be able to sign in to the platform console again.'
        }
        confirmLabel={toggling?.isActive ? 'Deactivate' : 'Activate'}
        variant={toggling?.isActive ? 'danger' : 'primary'}
        requireReason={false}
        onConfirm={async () => {
          const a = await platformService.admins.update(toggling.id, { isActive: !toggling.isActive });
          afterChange(`${fullName(a)} ${a.isActive ? 'activated' : 'deactivated'}.`);
        }}
      />
    </div>
  );
}

function AddAdminModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', role: 'admin', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bind = (key) => ({
    value: form[key],
    error: errors[key],
    onChange: (e) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
    },
  });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await platformService.admins.create(form));
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      setError(Object.keys(fe).length ? '' : err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Add platform administrator"
      description="They sign in at the platform console with this email and password. Share the password securely."
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="add-admin-form" loading={busy}>Add administrator</Button>
        </>
      }
    >
      <form id="add-admin-form" className={styles.modalForm} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.two}>
          <Input label="First name" required maxLength={100} {...bind('firstName')} />
          <Input label="Last name" required maxLength={100} {...bind('lastName')} />
        </div>
        <Input label="Email" type="email" required autoComplete="off" maxLength={254} {...bind('email')} />
        <Select label="Role" required options={ROLE_OPTIONS} hint={ROLE_HELP[form.role]} {...bind('role')} />
        <Input
          label="Temporary password"
          type="password"
          required
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. They can change it after signing in.`}
          {...bind('password')}
        />
      </form>
    </Modal>
  );
}

function RoleModal({ admin, onClose, onSaved }) {
  const [role, setRole] = useState(admin.role);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (role === admin.role) return onClose();
    setBusy(true);
    setError('');
    try {
      onSaved(await platformService.admins.update(admin.id, { role }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  }

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={`Role for ${fullName(admin)}`}
      description="Changing the role signs them out so the new permissions apply straight away."
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="role-form" loading={busy}>Save role</Button>
        </>
      }
    >
      <form id="role-form" className={styles.modalForm} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <Select label="Role" options={ROLE_OPTIONS} value={role} hint={ROLE_HELP[role]} onChange={(e) => setRole(e.target.value)} />
      </form>
    </Modal>
  );
}
