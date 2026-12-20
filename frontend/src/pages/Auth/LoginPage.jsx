import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowRight, Building2, Lock, Mail } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useBranding } from '../../context/BrandingContext.jsx';
import { usePublicBranding } from '../../hooks/usePublicBranding.js';
import { authService } from '../../services/authService.js';
import { fieldErrorsFrom, isSchoolAccessError } from '../../utils/errors.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import AuthLayout from '../../layouts/AuthLayout.jsx';
import Button from '../../components/common/Button.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import Input from '../../components/common/Input.jsx';
import Notification from '../../components/common/Notification.jsx';
import SchoolLogo from '../../components/common/SchoolLogo.jsx';
import styles from './LoginPage.module.css';

const REMEMBER_KEY = 'smc.rememberMe';
const GENERIC_BRAND = { name: 'School Management System', logoUrl: null, motto: null };

/**
 * School user sign-in: school code + email + password, for every role. The
 * code picks the school (many schools share the platform) and is remembered on
 * this device. Accounts that have a username may type it instead of the email.
 * After sign-in the app opens the role's own workspace; a temporary password
 * sends the user to /change-password first (ProtectedRoute).
 */

const ERROR_TEXT = {
  INVALID_CREDENTIALS: { type: 'error', text: 'The email or password is incorrect. Please try again.' },
  INVALID_SCHOOL_CODE: { type: 'error', text: 'That school code was not found. Check the code your school gave you.', field: 'schoolCode' },
  ACCOUNT_INACTIVE: { type: 'warning', text: 'This account has been deactivated. Contact your school administrator.' },
};
export default function LoginPage() {
  const { login, notice, clearNotice } = useAuth();
  const { setLoginBranding } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();

  const [schoolCode, setSchoolCode] = useState(() => authService.getLastSchoolCode());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => readStorage(REMEMBER_KEY) !== 'false');
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [showForgot, setShowForgot] = useState(false);

  const from = location.state?.from?.pathname ?? '/';
  const code = schoolCode.trim().toLowerCase();
  // The typed school's branding (public: name, logo, colours, welcome text).
  const schoolBranding = usePublicBranding(code);
  const branding = schoolBranding ?? GENERIC_BRAND;
  const signIn = schoolBranding?.loginPage;

  // Give the whole sign-in page that school's colours and theme while it is shown.
  useEffect(() => {
    setLoginBranding(schoolBranding);
  }, [schoolBranding, setLoginBranding]);
  useEffect(() => () => setLoginBranding(null), [setLoginBranding]);

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    clearNotice();

    const missing = {
      ...(code ? {} : { schoolCode: 'Enter your school code' }),
      ...(username.trim() ? {} : { username: 'Enter your email address' }),
      ...(password ? {} : { password: 'Enter your password' }),
    };
    setFieldErrors(missing);
    if (Object.keys(missing).length) return;

    setLoading(true);
    try {
      writeStorage(REMEMBER_KEY, String(remember));
      const u = await login(code, username, password, { remember });
      // A school admin of a pending / suspended / expired school may sign in to pay.
      navigate(u.school?.access?.allowed === false ? '/account' : from, { replace: true });
    } catch (err) {
      setFieldErrors(fieldErrorsFrom(err));
      const known = ERROR_TEXT[err.code];
      if (known) {
        setError(known);
        if (known.field) setFieldErrors({ [known.field]: 'Unknown school code' });
      } else if (err.code === 'TOO_MANY_ATTEMPTS') {
        setError({ type: 'warning', text: err.message });
      } else if (isSchoolAccessError(err)) {
        setError({ type: 'warning', text: err.message });
      } else {
        setError({ type: 'error', text: err.message });
      }
      setLoading(false);
    }
  }

  return (
    <AuthLayout brand={branding}>
      <div className={styles.wrap}>
        <div className={styles.head}>
          <SchoolLogo url={branding.loginLogoUrl ?? branding.logoUrl} size={56} className={styles.logo} />
          <p className={styles.school}>{signIn?.displayName || branding.name}</p>
          <h1 className={styles.title}>{signIn?.welcomeMessage || 'Welcome back'}</h1>
          <p className={styles.subtitle}>{signIn?.description || 'Sign in to continue to your school workspace.'}</p>
        </div>

        <form className={styles.form} onSubmit={onSubmit} noValidate>
          {notice && !error && <Notification type="info">{notice}</Notification>}
          {error && <Notification type={error.type}>{error.text}</Notification>}

          <Input
            label="School code"
            icon={Building2}
            autoComplete="organization"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus={!schoolCode}
            hint="The code your school was given, e.g. HI01"
            value={schoolCode}
            onChange={(e) => setSchoolCode(e.target.value)}
            error={fieldErrors.schoolCode}
          />
          <Input
            label="Email address"
            type="email"
            inputMode="email"
            icon={Mail}
            hint="Or your username, if you were given one"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus={Boolean(schoolCode)}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            error={fieldErrors.username}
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
            <Checkbox label="Remember me" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <button type="button" className={styles.linkButton} aria-expanded={showForgot} onClick={() => setShowForgot((v) => !v)}>
              Forgot password?
            </button>
          </div>
          {showForgot && (
            <Notification type="info" title="Forgot your password?">
              Ask your school administrator to reset it. They will give you a temporary password; sign in with it and you will be asked to
              choose a new one straight away.
            </Notification>
          )}

          <Button type="submit" variant="primary" block loading={loading} loadingText="Signing in…" iconRight={ArrowRight}>
            Sign in
          </Button>
        </form>

        <div className={styles.links}>
          <p>New school? <Link to="/register">Register your school</Link></p>
          <p><Link to="/platform/login">Platform administrator sign-in</Link></p>
        </div>
      </div>
    </AuthLayout>
  );
}
