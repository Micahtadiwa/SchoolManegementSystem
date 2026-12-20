import { useCallback, useEffect, useState } from 'react';
import {
  Activity, AlarmClock, Ban, BarChart3, Building2, CircleCheck, Coins, CreditCard, Crown, GraduationCap,
  Hourglass, Lock, LogOut, Mail, Receipt, RefreshCw, ShieldCheck, TrendingUp, Trophy, Users,
} from 'lucide-react';
import { PLATFORM_ROLE_LABELS } from '@smc/shared';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { formatCents, formatDate, formatDateTime, formatLongDate, formatNumber, fullName, greeting, timeAgo } from '../../utils/format.js';
import { PAYMENT_METHOD_LABELS, SCHOOL_STATUS } from '../../utils/status.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ActivityTimeline from '../Platform/components/ActivityTimeline.jsx';
import MonthlyBars from './MonthlyBars.jsx';
import { isSignedOutError, superAdminService, superAdminTokenStore } from './superAdminSession.js';
import styles from './SuperAdminDashboardPage.module.css';

/** Keep the page out of search engines and give it a neutral tab title while open. */
function usePrivatePage() {
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    document.title = 'Dashboard';
    return () => {
      meta.remove();
      document.title = previousTitle;
    };
  }, []);
}

/**
 * The super admin's private dashboard at /superadmindashboard. Not linked from
 * anywhere and not part of the school workspace or the platform console: it
 * has its own sign-in and session. The API is the real gate: it answers 404 to
 * anyone who is not a signed-in super admin.
 */
export default function SuperAdminDashboardPage() {
  usePrivatePage();
  const [signedIn, setSignedIn] = useState(() => Boolean(superAdminTokenStore.get()));
  const [notice, setNotice] = useState(null);

  const signOut = useCallback((message = null) => {
    superAdminTokenStore.set(null);
    setNotice(message);
    setSignedIn(false);
  }, []);

  return signedIn ? (
    <Dashboard onSignOut={signOut} />
  ) : (
    <SignIn
      notice={notice}
      onSignedIn={() => {
        setNotice(null);
        setSignedIn(true);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------

function SignIn({ notice, onSignedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    const missing = {
      ...(email.trim() ? {} : { email: 'Enter your email' }),
      ...(password ? {} : { password: 'Enter your password' }),
    };
    setFieldErrors(missing);
    if (Object.keys(missing).length) return;

    setLoading(true);
    try {
      const { token } = await superAdminService.login(email, password);
      // Session only: closing the browser signs the super admin out.
      superAdminTokenStore.set(token, { remember: false });
      onSignedIn();
    } catch (err) {
      setFieldErrors(fieldErrorsFrom(err));
      setError(err.code === 'INVALID_CREDENTIALS' ? 'The email or password is incorrect.' : err.message);
      setLoading(false);
    }
  }

  return (
    <main className={styles.signInWrap}>
      <Card className={styles.signInCard}>
        <div className={styles.signInHead}>
          <span className={styles.signInIcon}><Crown size={22} aria-hidden="true" /></span>
          <h1 className={styles.signInTitle}>Super admin</h1>
          <p className={styles.muted}>Sign in with your super administrator account.</p>
        </div>
        <form className={styles.signInForm} onSubmit={onSubmit} noValidate>
          {notice && !error && <Notification type="info">{notice}</Notification>}
          {error && <Notification type="error">{error}</Notification>}
          <Input
            label="Email"
            type="email"
            icon={Mail}
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            autoFocus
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
          <Button type="submit" variant="primary" loading={loading}>Sign in</Button>
        </form>
      </Card>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

/** Money kept per currency: the largest first, the rest as a note. */
function money(list = []) {
  if (!list.length) return { value: formatCents(0), note: null };
  const [top, ...rest] = list;
  return {
    value: formatCents(top.amountCents, top.currency),
    note: rest.length ? `+ ${rest.map((r) => formatCents(r.amountCents, r.currency)).join(', ')}` : null,
  };
}

function Dashboard({ onSignOut }) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    superAdminService.overview().then(
      (data) => !cancelled && setState({ data, error: null, loading: false }),
      (error) => {
        if (cancelled) return;
        if (isSignedOutError(error)) onSignOut('Your session has ended. Please sign in again.');
        else setState((s) => ({ ...s, error, loading: false }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [nonce, onSignOut]);

  const d = state.data;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}><Crown size={14} aria-hidden="true" /> Super admin · {formatLongDate()}</p>
          <h1 className={styles.title}>{greeting()}</h1>
          <p className={styles.muted}>
            Everything happening on the platform, in one place.
            {d && <> Updated <time dateTime={d.generatedAt} title={formatDateTime(d.generatedAt)}>{timeAgo(d.generatedAt)}</time>.</>}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button icon={RefreshCw} loading={state.loading && Boolean(d)} onClick={() => setNonce((n) => n + 1)}>Refresh</Button>
          <Button variant="ghost" icon={LogOut} onClick={() => onSignOut(null)}>Sign out</Button>
        </div>
      </header>

      {state.error && (
        <Notification type="error" title="Couldn't load the dashboard">
          {state.error.message}{' '}
          <Button size="sm" variant="ghost" onClick={() => setNonce((n) => n + 1)}>Try again</Button>
        </Notification>
      )}

      {!d && state.loading ? <LoadingSpinner block label="Loading the platform overview…" /> : d && <Overview d={d} />}
    </main>
  );
}

function Overview({ d }) {
  const n = formatNumber;
  const byStatus = d.schools.byStatus;
  const byApproval = d.schools.byApprovalStatus;
  const thisMonth = money(d.revenue.thisMonth);
  const allTime = money(d.revenue.allTime);
  const running = money(d.revenue.runningMonthly);

  // The chart shows the platform's main currency (the one with the most revenue).
  const currency = d.revenue.allTime[0]?.currency ?? 'USD';
  const revenuePoints = d.trend.map((t) => ({
    month: t.month,
    value: t.revenue.find((r) => r.currency === currency)?.amountCents ?? 0,
  }));
  const schoolPoints = d.trend.map((t) => ({ month: t.month, value: t.newSchools }));
  const { pendingApprovals, pendingPayments, expiringSoon } = d.attention;

  return (
    <>
      <section className={styles.stats} aria-label="Key figures">
        <DashboardCard icon={Building2} label="Schools" value={n(d.schools.total)}
          note={`${n(byStatus.active ?? 0)} active · ${n(byStatus.pending ?? 0)} pending`} />
        <DashboardCard icon={Hourglass} tone="accent" label="Pending approvals" value={n(byApproval.pending ?? 0)}
          note="Registrations waiting for review" />
        <DashboardCard icon={Receipt} tone="accent" label="Payments to verify" value={n(d.attention.pendingPaymentCount)}
          note="Submitted by schools, not yet checked" />
        <DashboardCard icon={Ban} tone="neutral" label="Suspended schools" value={n(byStatus.suspended ?? 0)} />
        <DashboardCard icon={Coins} tone="success" label="Revenue this month" value={thisMonth.value}
          note={thisMonth.note ?? 'Verified subscription payments'} />
        <DashboardCard icon={TrendingUp} tone="success" label="Revenue all time" value={allTime.value}
          note={allTime.note ?? 'Verified subscription payments'} />
        <DashboardCard icon={CreditCard} label="Running subscriptions" value={n(d.subscriptions.paidRunning)}
          note={`${running.value} / month · ${n(d.subscriptions.trialsRunning)} free trial${d.subscriptions.trialsRunning === 1 ? '' : 's'}`} />
        <DashboardCard icon={Users} label="Billable users" value={n(d.users.billable)}
          note={`+ ${n(d.users.freeParents)} parent${d.users.freeParents === 1 ? '' : 's'} (free) · ${n(d.students)} students`} />
      </section>

      <div className={styles.grid}>
        <Card title="Revenue by month" subtitle={`Verified payments, ${currency}`} icon={BarChart3}>
          <MonthlyBars points={revenuePoints} format={(v) => formatCents(v, currency)} label={`Verified revenue by month, ${currency}`} empty="No verified payments in the last 6 months." />
        </Card>
        <Card title="New schools by month" subtitle="Registrations, approved or not" icon={GraduationCap}>
          <MonthlyBars points={schoolPoints} format={(v) => `${n(v)} school${v === 1 ? '' : 's'}`} label="New school registrations by month" empty="No new schools in the last 6 months." />
        </Card>
      </div>

      <div className={styles.grid}>
        <Card title="Waiting for approval" subtitle="Oldest first" icon={Hourglass}>
          <DataTable
            caption="Schools waiting for approval"
            empty="No registrations are waiting."
            rows={pendingApprovals}
            columns={[
              { key: 'name', header: 'School', primary: true, render: (r) => <SchoolCell school={r} /> },
              {
                key: 'start', header: 'Start',
                render: (r) => (r.start?.isTrial
                  ? <Badge tone="success">Free trial</Badge>
                  : r.start ? <Badge tone="accent">Pays {formatCents(r.start.amountCents, r.start.currency)}</Badge> : '—'),
              },
              { key: 'createdAt', header: 'Registered', align: 'right', render: (r) => formatDate(r.createdAt) },
            ]}
          />
        </Card>

        <Card title="Payments to verify" subtitle="Oldest first" icon={Receipt}>
          <DataTable
            caption="Payments waiting for verification"
            empty="No payments are waiting."
            rows={pendingPayments}
            columns={[
              { key: 'school', header: 'School', primary: true, render: (r) => <SchoolCell school={r.school} /> },
              {
                key: 'ref', header: 'Reference',
                render: (r) => (
                  <span className={styles.cellMain}>
                    <span>{r.reference}</span>
                    <span className={styles.cellSub}>{PAYMENT_METHOD_LABELS[r.method] ?? r.method}</span>
                  </span>
                ),
              },
              { key: 'amount', header: 'Amount', align: 'right', render: (r) => formatCents(r.amountCents, r.currency) },
            ]}
          />
        </Card>

        <Card title="Ending in the next 14 days" subtitle="Running subscriptions and trials" icon={AlarmClock}>
          <DataTable
            caption="Subscriptions ending soon"
            empty="Nothing ends in the next 14 days."
            rows={expiringSoon}
            columns={[
              { key: 'school', header: 'School', primary: true, render: (r) => <SchoolCell school={r.school} /> },
              { key: 'kind', header: 'Type', render: (r) => (r.isTrial ? 'Free trial' : 'Paid month') },
              { key: 'endDate', header: 'Ends', align: 'right', render: (r) => formatDate(r.endDate) },
            ]}
          />
        </Card>

        <Card title="Largest schools" subtitle="By billable users (parents are free)" icon={Trophy}>
          <DataTable
            caption="Largest schools by billable users"
            empty="No schools have users yet."
            rows={d.topSchools}
            columns={[
              { key: 'name', header: 'School', primary: true, render: (r) => <SchoolCell school={r} /> },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge map={SCHOOL_STATUS} value={r.status} /> },
              { key: 'users', header: 'Users', align: 'right', render: (r) => n(r.billableUsers) },
            ]}
          />
        </Card>
      </div>

      <div className={styles.gridWide}>
        <Card title="Platform administrators" subtitle="Who can manage the platform" icon={ShieldCheck}>
          <DataTable
            caption="Platform administrators"
            rows={d.admins}
            columns={[
              {
                key: 'name', header: 'Name', primary: true,
                render: (a) => (
                  <span className={styles.cellMain}>
                    <span className={styles.cellTitle}>{fullName(a)}</span>
                    <span className={styles.cellSub}>{a.email}</span>
                  </span>
                ),
              },
              { key: 'role', header: 'Role', render: (a) => PLATFORM_ROLE_LABELS[a.role] ?? a.role },
              {
                key: 'status', header: 'Status',
                render: (a) => (a.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge tone="neutral" dot>Deactivated</Badge>),
              },
              { key: 'lastLogin', header: 'Last sign-in', align: 'right', render: (a) => (a.lastLoginAt ? timeAgo(a.lastLoginAt) : 'Never') },
            ]}
          />
        </Card>

        <Card title="Recent activity" subtitle="Across the whole platform" icon={Activity}>
          <ActivityTimeline entries={d.activity} showSchool={false} />
        </Card>
      </div>

      <p className={styles.footnote}>
        <CircleCheck size={14} aria-hidden="true" /> To approve schools or verify payments, use the platform console.
      </p>
    </>
  );
}

function SchoolCell({ school }) {
  if (!school) return '—';
  return (
    <span className={styles.cellMain}>
      <span className={styles.cellTitle}>{school.name}</span>
      <span className={styles.cellSub}>{school.code.toUpperCase()}</span>
    </span>
  );
}
