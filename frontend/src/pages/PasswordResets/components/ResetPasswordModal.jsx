import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { PASSWORD_MIN_LENGTH, passwordResetSchema, zodErrorPaths } from '@smc/shared';
import { passwordResetService } from '../../../services/passwordResetService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import OneTimePassword from '../../../components/common/OneTimePassword.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import styles from './ResetPasswordModal.module.css';

const EMPTY = { password: '', confirmPassword: '' };

/**
 * Confirms and performs a password reset for one user. Option A: the API
 * generates a random temporary password, shown here once with a copy button.
 * Option B: the admin types one twice. Either way the user must choose their
 * own password at next sign-in and is signed out everywhere now.
 */
export default function ResetPasswordModal({ user, open, onClose, onDone }) {
  const [mode, setMode] = useState('generate');
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState(null); // generated password, after a successful reset
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (open) {
      setMode('generate');
      setForm(EMPTY);
      setErrors({});
      setError(null);
      setSecret(null);
      setDone(false);
    }
  }, [open, user?.id]);

  // Never keep a typed or generated password around once the dialog closes.
  const close = () => {
    setForm(EMPTY);
    setSecret(null);
    onClose();
  };

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function submit(e) {
    e?.preventDefault();
    setError(null);
    const body = mode === 'set' ? { mode, ...form } : { mode };
    const check = passwordResetSchema.safeParse(body);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setBusy(true);
    try {
      const result = await passwordResetService.reset(user.id, body);
      setForm(EMPTY);
      setDone(true);
      if (result.temporaryPassword) setSecret(result.temporaryPassword);
      onDone(result);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;

  return (
    <Modal
      open={open}
      onClose={close}
      title={done ? 'Password reset' : 'Reset password?'}
      description={done ? null : 'The user will be signed out on every device and must choose a new password the next time they sign in.'}
      footer={
        done ? (
          <Button variant="primary" onClick={close}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
            <Button variant="primary" icon={KeyRound} loading={busy} loadingText="Resetting…" onClick={submit}>Reset password</Button>
          </>
        )
      }
    >
      <div className={styles.stack}>
        <DetailList
          items={[
            { label: 'Full name', value: user.fullName },
            { label: 'Username', value: user.username ?? `None (signs in with ${user.email})` },
            { label: 'Account type', value: user.roleLabel },
          ]}
        />
        {done ? (
          secret ? (
            <OneTimePassword password={secret} who={user.fullName} onDone={close} />
          ) : (
            <Notification type="success" title="Temporary password set">
              Give {user.fullName} the password you typed. They must choose their own the first time they sign in.
            </Notification>
          )
        ) : (
          <form onSubmit={submit} noValidate className={styles.stack}>
            {error && <Notification type="error">{error}</Notification>}
            <SegmentedControl
              label="New temporary password"
              size="sm"
              options={[{ value: 'generate', label: 'Generate a password' }, { value: 'set', label: 'Set a password' }]}
              value={mode}
              onChange={setMode}
            />
            {mode === 'generate' ? (
              <p className={styles.muted}>
                A random 12-character password is made for you and shown once, with a copy button. It is not based on any personal details.
              </p>
            ) : (
              <>
                <Input label="Temporary password" type="password" autoComplete="new-password" required value={form.password} error={errors.password} onChange={set('password')} hint={`At least ${PASSWORD_MIN_LENGTH} characters. Avoid names, admission numbers and birthdays.`} />
                <Input label="Confirm password" type="password" autoComplete="new-password" required value={form.confirmPassword} error={errors.confirmPassword} onChange={set('confirmPassword')} />
              </>
            )}
            {!user.isActive && (
              <Notification type="warning">This account is deactivated: they can't sign in until it is activated again on their profile page.</Notification>
            )}
            {/* Lets Enter submit the form. */}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </div>
    </Modal>
  );
}
