import { useEffect, useState } from 'react';
import { KeyRound, Link2, Power, Save, ShieldCheck, UserPlus } from 'lucide-react';
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  canGrantRole,
  staffAccountCreateSchema,
  staffAccountUpdateSchema,
  staffFullName,
  zodErrorPaths,
} from '@smc/shared';
import { useAuth } from '../../../context/AuthContext.jsx';
import { staffService } from '../../../services/staffService.js';
import { staffRoleOptions } from '../staffRoles.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import { formatDateTime } from '../../../utils/format.js';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import ConfirmationModal from '../../../components/common/ConfirmationModal.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import Input from '../../../components/common/Input.jsx';
import Notification from '../../../components/common/Notification.jsx';
import OneTimePassword from '../../../components/common/OneTimePassword.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import Select from '../../../components/common/Select.jsx';
import styles from './StaffForms.module.css';

const ROLE_HELP = ROLE_DESCRIPTIONS;

function CreateAccount({ staff, onCreated }) {
  const { user } = useAuth();
  const actorRole = user.accountRole ?? user.role;
  const [mode, setMode] = useState('new');
  const [form, setForm] = useState({ email: staff.email ?? '', username: '', role: staff.staffType === 'teaching' ? 'teacher' : '', password: '' });
  const [passwordMode, setPasswordMode] = useState('generate');
  const [linkable, setLinkable] = useState(null);
  const [userId, setUserId] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode === 'link' && !linkable) staffService.linkableAccounts().then(setLinkable, (err) => setError(err.message));
  }, [mode, linkable]);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (mode === 'link') {
        if (!userId) {
          setErrors({ userId: 'Choose an account' });
          return;
        }
        const { account } = await staffService.linkAccount(staff.id, userId);
        onCreated(account, null);
        return;
      }
      const body = { ...form, password: passwordMode === 'type' ? form.password : '' };
      const check = staffAccountCreateSchema.safeParse(body);
      if (!check.success) {
        setErrors(zodErrorPaths(check.error));
        return;
      }
      const { account, temporaryPassword } = await staffService.createAccount(staff.id, check.data);
      onCreated(account, temporaryPassword);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  return (
    <form onSubmit={submit} noValidate className={styles.stack}>
      <p className={styles.muted}>
        {staffFullName(staff)} has no sign-in account. Their job title doesn't give any access by itself; the system role below decides what they can do.
      </p>
      <SegmentedControl label="Account" hideLabel options={[{ value: 'new', label: 'Create a new account' }, { value: 'link', label: 'Link an existing account' }]} value={mode} onChange={setMode} />
      {error && <Notification type="error">{error}</Notification>}
      {mode === 'new' ? (
        <>
          <div className={styles.grid3}>
            <Input label="Email" required type="email" autoComplete="off" value={form.email} error={errors.email} onChange={set('email')} hint="They can sign in with this" />
            <Input label="Username" autoComplete="off" value={form.username} error={errors.username} onChange={set('username')} hint="Optional, e.g. t.moyo" />
            <Select label="System role" required placeholder="Choose a role" options={staffRoleOptions(staff.staffType, actorRole)} value={form.role} error={errors.role} onChange={set('role')} hint={ROLE_HELP[form.role]} />
          </div>
          <SegmentedControl
            label="First password"
            options={[{ value: 'generate', label: 'Set automatically' }, { value: 'type', label: "I'll type one" }]}
            value={passwordMode}
            onChange={setPasswordMode}
          />
          {passwordMode === 'generate' && (
            <p className={styles.muted}>
              Made as set in Settings → Registration (a secure random password unless your school chose surnames) and shown once after saving. They must choose their own password at first sign-in.
            </p>
          )}
          {passwordMode === 'type' && (
            <Input label="Temporary password" type="password" autoComplete="new-password" value={form.password} error={errors.password} onChange={set('password')} hint="At least 8 characters. They must change it at first sign-in." />
          )}
          <p className={styles.muted}>Every active account except parents counts toward the school's monthly subscription.</p>
          <div className={styles.buttons}>
            <Button type="submit" variant="primary" icon={UserPlus} loading={saving} loadingText="Creating…">Create account</Button>
          </div>
        </>
      ) : (
        <>
          <Select
            label="Existing account"
            placeholder={linkable ? (linkable.length ? 'Choose an account' : 'No unlinked staff accounts') : 'Loading…'}
            options={(linkable ?? []).map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName} · ${u.email} · ${ROLE_LABELS[u.role]}${u.isActive ? '' : ' (inactive)'}` }))}
            value={userId}
            error={errors.userId}
            onChange={(e) => setUserId(e.target.value)}
            hint="For example the administrator account made when the school registered."
          />
          <div className={styles.buttons}>
            <Button type="submit" variant="primary" icon={Link2} loading={saving} loadingText="Linking…" disabled={!linkable?.length}>Link account</Button>
          </div>
        </>
      )}
    </form>
  );
}

/**
 * StaffAccountForm: the employee's sign-in account. Create (or link) one,
 * change email / username / system role, switch it on or off, and reset the
 * password. Passwords are never shown, except a new temporary one, once.
 * `onChange(account)` after every change.
 */
export default function StaffAccountForm({ staff, onChange }) {
  const { user } = useAuth();
  const actorRole = user.accountRole ?? user.role;
  const account = staff.account;
  const [secret, setSecret] = useState(null);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null); // 'toggle' | 'reset'

  useEffect(() => {
    if (account) setForm({ email: account.email, username: account.username ?? '', role: account.role });
  }, [account]);

  async function save(e) {
    e.preventDefault();
    const check = staffAccountUpdateSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setNotice(null);
    try {
      const { account: updated } = await staffService.updateAccount(staff.id, check.data);
      onChange(updated);
      setNotice({ type: 'success', text: 'Account saved.' });
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setNotice({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  return (
    <Card title="Sign-in account" subtitle="System access is separate from the job title" icon={ShieldCheck}>
      <div className={styles.stack}>
        {secret && <OneTimePassword password={secret} who={staffFullName(staff)} onDone={() => setSecret(null)} />}
        {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}

        {!account ? (
          staff.archivedAt ? (
            <p className={styles.muted}>Former staff can't be given an account. Restore them first.</p>
          ) : (
            <CreateAccount
              staff={staff}
              onCreated={(acc, temp) => {
                onChange(acc);
                if (temp) setSecret(temp);
                setNotice({ type: 'success', text: temp ? 'Account created.' : 'Account ready. They must change the password you typed at first sign-in.' });
              }}
            />
          )
        ) : (
          <>
            <div className={styles.row}>
              <Badge tone={account.isActive ? 'success' : 'neutral'} dot>{account.isActive ? 'Active' : 'Deactivated'}</Badge>
              <Badge tone="primary">{ROLE_LABELS[account.role]}</Badge>
              {account.mustChangePassword && <Badge tone="accent">Must change password at next sign-in</Badge>}
            </div>
            <DetailList
              columns={2}
              items={[
                { label: 'Last sign-in', value: account.lastLoginAt ? formatDateTime(account.lastLoginAt) : 'Never signed in' },
                { label: 'Account created', value: formatDateTime(account.createdAt) },
                { label: 'Password', value: 'Hidden. Passwords are stored encrypted and are never shown.' },
              ]}
            />
            {form && !canGrantRole(actorRole, account.role) && (
              <Notification type="info">Only an administrator or the principal can change a {ROLE_LABELS[account.role]} account.</Notification>
            )}
            {form && canGrantRole(actorRole, account.role) && (
              <form onSubmit={save} noValidate className={styles.stack}>
                <div className={styles.grid3}>
                  <Input label="Email" type="email" value={form.email} error={errors.email} onChange={set('email')} />
                  <Input label="Username" value={form.username} error={errors.username} onChange={set('username')} hint="Optional" />
                  <Select label="System role" options={staffRoleOptions(staff.staffType, actorRole, account.role)} value={form.role} error={errors.role} onChange={set('role')} disabled={staff.isSelf} hint={staff.isSelf ? "You can't change your own role" : ROLE_HELP[form.role]} />
                </div>
                <div className={styles.buttons}>
                  {!staff.isSelf && (
                    <>
                      <Button icon={KeyRound} onClick={() => setConfirm('reset')} disabled={!account.isActive}>Reset password</Button>
                      <Button icon={Power} onClick={() => setConfirm('toggle')}>{account.isActive ? 'Deactivate' : 'Activate'}</Button>
                    </>
                  )}
                  <Button type="submit" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save account</Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      <ConfirmationModal
        open={confirm === 'reset'}
        onClose={() => setConfirm(null)}
        title="Reset password?"
        tone="primary"
        icon={KeyRound}
        confirmLabel="Reset password"
        busyLabel="Resetting…"
        onConfirm={async () => {
          const { temporaryPassword } = await staffService.resetPassword(staff.id);
          setConfirm(null);
          setSecret(temporaryPassword);
          onChange({ ...account, mustChangePassword: true });
        }}
      >
        <p>{staffFullName(staff)} will be signed out everywhere and given a new random password, shown to you once. They must choose their own at next sign-in.</p>
      </ConfirmationModal>
      <ConfirmationModal
        open={confirm === 'toggle'}
        onClose={() => setConfirm(null)}
        title={account?.isActive ? 'Deactivate account?' : 'Activate account?'}
        tone={account?.isActive ? 'danger' : 'primary'}
        icon={Power}
        confirmLabel={account?.isActive ? 'Deactivate' : 'Activate'}
        onConfirm={async () => {
          const { account: updated } = await staffService.updateAccount(staff.id, { isActive: !account.isActive });
          setConfirm(null);
          onChange(updated);
          setNotice({ type: 'success', text: updated.isActive ? 'Account activated.' : 'Account deactivated and signed out everywhere.' });
        }}
      >
        <p>
          {account?.isActive
            ? `${staffFullName(staff)} won't be able to sign in until the account is activated again. Their staff record isn't changed.`
            : `${staffFullName(staff)} will be able to sign in again.`}
        </p>
      </ConfirmationModal>
    </Card>
  );
}
