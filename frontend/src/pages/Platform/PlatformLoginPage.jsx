import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowRight, Building2, Lock, Mail, ReceiptText, ShieldCheck } from 'lucide-react';
import { usePlatformAuth } from '../../context/PlatformAuthContext.jsx';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import AuthLayout from '../../layouts/AuthLayout.jsx';
import { PLATFORM_NAME } from '../../utils/platform.js';
import Button from '../../components/common/Button.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import Input from '../../components/common/Input.jsx';
import Notification from '../../components/common/Notification.jsx';
import SchoolLogo from '../../components/common/SchoolLogo.jsx';
import styles from '../Auth/LoginPage.module.css';

const REMEMBER_KEY = 'smc.platformRememberMe';

const HIGHLIGHTS = [
  { icon: Building2, text: 'Approve, suspend and reactivate schools' },
  { icon: ReceiptText, text: 'Verify subscription payments' },
  { icon: ShieldCheck, text: 'Plans, pricing and platform administrators' },
];

/** Platform administrator sign-in. Separate from school sign-in: no school code, own token. */
export default function PlatformLoginPage() {
  const { login, notice, clearNotice } = usePlatformAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => readStorage(REMEMBER_KEY) === 'true');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const from = location.state?.from?.pathname ?? '/platform';

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    clearNotice();
    const missing = {
      ...(email.trim() ? {} : { email: 'Enter your email' }),
      ...(password ? {} : { password: 'Enter your password' }),
    };
    setFieldErrors(missing);
    if (Object.keys(missing).length) return;

    setLoading(true);
    try {
      writeStorage(REMEMBER_KEY, String(remember));
      await login(email, password, { remember });
      navigate(from, { replace: true });
    } catch (err) {
      setFieldErrors(fieldErrorsFrom(err));
      setError(err.code === 'INVALID_CREDENTIALS' ? 'The email or password is incorrect. Please try again.' : err.message);
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      brand={{ name: PLATFORM_NAME }}
      headline="Every school on the platform,"
      headlineAccent="managed centrally."
      highlights={HIGHLIGHTS}
    >
      <div className={styles.wrap}>
        <div className={styles.head}>
          <SchoolLogo size={56} className={styles.logo} />
          <p className={styles.school}>Platform Console</p>
          <h1 className={styles.title}>Administrator sign-in</h1>
          <p className={styles.subtitle}>For the platform owner and authorised platform administrators only.</p>
        </div>

        <form className={styles.form} onSubmit={onSubmit} noValidate>
          {notice && !error && <Notification type="info">{notice}</Notification>}
          {error && <Notification type="error">{error}</Notification>}
          <Input
            label="Email"
            type="email"
            icon={Mail}
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />
          <Input
            label="Password"
            type="password"
            icon={Lock}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />
          <div className={styles.row}>
            <Checkbox label="Keep me signed in" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          </div>
          <Button type="submit" variant="primary" block loading={loading} loadingText="Signing in…" iconRight={ArrowRight}>
            Sign in
          </Button>
        </form>

        <div className={styles.links}>
          <p>School staff, parents and students: <Link to="/login">sign in to your school</Link></p>
        </div>
      </div>
    </AuthLayout>
  );
}
