import { useState } from 'react';
import { useNavigate } from 'react-router';
import { KeyRound } from 'lucide-react';
import { PASSWORD_MIN_LENGTH } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePlatformAuth } from '../../context/PlatformAuthContext.jsx';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Input from '../../components/common/Input.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import styles from './ChangePasswordPage.module.css';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

/** Works for both sessions: pass `platform` inside the platform console. */
export default function ChangePasswordPage({ platform = false }) {
  const school = useAuth();
  const platformAuth = usePlatformAuth();
  const { changePassword } = platform ? platformAuth : school;
  const navigate = useNavigate();
  // Signed in with a temporary password from an admin: must choose their own first.
  const forced = !platform && Boolean(school.user?.mustChangePassword);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  const bind = (key) => ({
    value: form[key],
    error: errors[key],
    onChange: (e) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
    },
  });

  async function onSubmit(e) {
    e.preventDefault();
    setStatus(null);
    // Matching the two new passwords is a form-only check; the API validates the rest.
    if (form.confirm !== form.newPassword) {
      setErrors({ confirm: 'The two new passwords do not match' });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await changePassword(form.currentPassword, form.newPassword);
      if (forced) {
        navigate('/', { replace: true });
        return;
      }
      setForm(EMPTY);
      setStatus({ type: 'success', text: 'Password changed. You have been signed out on your other devices.' });
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setStatus({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader icon={KeyRound} title="Change password" description="Choose a strong password that you don't use anywhere else." />

      <Card as="form" onSubmit={onSubmit} noValidate>
        <div className={styles.form}>
          {forced && (
            <Notification type="warning" title="Choose your own password">
              Your administrator gave you a temporary password. Enter it below as your current password, then choose a new one to continue.
            </Notification>
          )}
          {status && <Notification type={status.type} onClose={() => setStatus(null)}>{status.text}</Notification>}
          <Input label="Current password" type="password" autoComplete="current-password" required {...bind('currentPassword')} />
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            hint={`At least ${PASSWORD_MIN_LENGTH} characters`}
            {...bind('newPassword')}
          />
          <Input label="Confirm new password" type="password" autoComplete="new-password" required {...bind('confirm')} />
          <div className={styles.actions}>
            <Button type="submit" variant="primary" loading={saving} loadingText="Saving…">
              Change password
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
