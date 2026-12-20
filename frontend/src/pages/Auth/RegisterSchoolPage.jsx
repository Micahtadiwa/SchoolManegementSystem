import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { PASSWORD_MIN_LENGTH, SCHOOL_TYPES, SCHOOL_TYPE_LABELS, formatMoney, formatMonths, schoolCodePrefix } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { registrationService } from '../../services/registrationService.js';
import { pricingSummary } from '../../utils/billing.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import { cx } from '../../utils/cx.js';
import { PLATFORM_NAME } from '../../utils/platform.js';
import AuthLayout from '../../layouts/AuthLayout.jsx';
import Button from '../../components/common/Button.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import styles from './RegisterSchoolPage.module.css';

const EMPTY = {
  name: '', type: '', address: '', phone: '', email: '',
  adminFirstName: '', adminLastName: '', adminEmail: '', adminUsername: '', adminPassword: '', confirm: '',
  planCode: '',
  startWithTrial: true,
};

/**
 * Public school registration. Creates the school (pending) and its first
 * administrator. Nothing is approved here: a platform administrator approves
 * the school, which starts its free trial. After the trial the school pays
 * per user, monthly (parents are free).
 */
export default function RegisterSchoolPage() {
  const { startSession } = useAuth();
  const navigate = useNavigate();
  const plans = useAsync(() => registrationService.plans(), 'plans');
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };
  const chosenPlan = plans.data?.find((p) => p.code === form.planCode) ?? plans.data?.[0] ?? null;
  const bind = (key) => ({ value: form[key], error: errors[key], onChange: (e) => set(key, e.target.value) });

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (form.adminPassword !== form.confirm) {
      setErrors({ confirm: 'The two passwords do not match' });
      return;
    }
    setSaving(true);
    try {
      const { confirm: _confirm, ...body } = form;
      const { token, user, subscription } = await registrationService.register(body);
      startSession(token, user, { remember: false });
      navigate('/account', {
        replace: true,
        state: { justRegistered: true, schoolCode: user?.school?.code, startedWithTrial: subscription?.isTrial ?? false },
      });
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      setError(Object.keys(fe).length ? 'Please check the highlighted fields.' : err.message);
      setSaving(false);
    }
  }

  return (
    <AuthLayout
      brand={{ name: PLATFORM_NAME }}
      headline="Bring your school online"
      headlineAccent="in a few minutes."
    >
      <div className={styles.wrap}>
        <div className={styles.head}>
          <h1 className={styles.title}>Register your school</h1>
          <p className={styles.subtitle}>
            Your school will be reviewed by the platform team. Start with a free trial or pay your
            first month now; once the school is approved, everyone at your school can sign in.
          </p>
        </div>

        <form className={styles.form} onSubmit={onSubmit} noValidate>
          {error && <Notification type="error">{error}</Notification>}

          <fieldset className={styles.section}>
            <legend>School details</legend>
            <Input
              label="School name"
              required
              autoFocus
              maxLength={150}
              hint={
                form.name.trim()
                  ? `Your sign-in code will be ${schoolCodePrefix(form.name).toUpperCase()} plus a number, e.g. ${schoolCodePrefix(form.name).toUpperCase()}01. It is created when you register.`
                  : 'Your school code (first two letters of the name plus a number) is created when you register.'
              }
              {...bind('name')}
            />
            <Select
              label="Type of school"
              required
              placeholder="Choose…"
              options={SCHOOL_TYPES.map((t) => ({ value: t, label: SCHOOL_TYPE_LABELS[t] }))}
              {...bind('type')}
            />
            <Input label="Address" as="textarea" required maxLength={500} {...bind('address')} />
            <div className={styles.two}>
              <Input label="Phone" type="tel" required maxLength={50} {...bind('phone')} />
              <Input label="School email" type="email" required maxLength={254} {...bind('email')} />
            </div>
          </fieldset>

          <fieldset className={styles.section}>
            <legend>School administrator</legend>
            <p className={styles.legendNote}>The first administrator account. It can add other staff later.</p>
            <div className={styles.two}>
              <Input label="First name" required autoComplete="given-name" maxLength={100} {...bind('adminFirstName')} />
              <Input label="Last name" required autoComplete="family-name" maxLength={100} {...bind('adminLastName')} />
            </div>
            <div className={styles.two}>
              <Input label="Email" type="email" required autoComplete="email" maxLength={254} {...bind('adminEmail')} />
              <Input label="Username" autoCapitalize="none" spellCheck={false} hint="Optional" maxLength={30} {...bind('adminUsername')} />
            </div>
            <div className={styles.two}>
              <Input
                label="Password"
                type="password"
                required
                autoComplete="new-password"
                hint={`At least ${PASSWORD_MIN_LENGTH} characters`}
                {...bind('adminPassword')}
              />
              <Input label="Confirm password" type="password" required autoComplete="new-password" {...bind('confirm')} />
            </div>
          </fieldset>

          <fieldset className={styles.section}>
            <legend>Pricing</legend>
            {plans.loading ? (
              <LoadingSpinner label="Loading plans…" />
            ) : plans.error ? (
              <Notification type="error">
                Couldn't load the plans. <button type="button" className={styles.linkButton} onClick={plans.reload}>Try again</button>
              </Notification>
            ) : plans.data.length === 0 ? (
              <Notification type="info">Registration is closed right now. Please try again later.</Notification>
            ) : plans.data.length === 1 ? (
              <PlanSummary plan={plans.data[0]} />
            ) : (
              <div className={styles.plans} role="radiogroup" aria-label="Subscription plan">
                {plans.data.map((p) => {
                  // No choice made: the API uses the first (standard) plan.
                  const selected = form.planCode ? form.planCode === p.code : p === plans.data[0];
                  return (
                    <label key={p.code} className={cx(styles.plan, selected && styles.planSelected)}>
                      <input
                        type="radio"
                        name="planCode"
                        value={p.code}
                        checked={selected}
                        onChange={() => set('planCode', p.code)}
                        className="sr-only"
                      />
                      <span className={styles.planHead}>
                        <span className={styles.planName}>{p.name}</span>
                        {selected && <Check size={16} aria-hidden="true" />}
                      </span>
                      <PlanPrice plan={p} />
                    </label>
                  );
                })}
              </div>
            )}
            {errors.planCode && <p className={styles.fieldError}>{errors.planCode}</p>}
          </fieldset>

          {chosenPlan && (
            <fieldset className={styles.section}>
              <legend>How do you want to start?</legend>
              {chosenPlan.trialMonths > 0 ? (
                <div className={styles.plans} role="radiogroup" aria-label="How do you want to start?">
                  {[
                    {
                      value: true,
                      title: `Free trial for ${formatMonths(chosenPlan.trialMonths)}`,
                      text: 'Nothing to pay now. The trial starts when the platform team approves your school; after it, you pay per user each month.',
                    },
                    {
                      value: false,
                      title: 'Pay now',
                      text: `Pay your first month now (${formatMoney(chosenPlan.newUserPriceCents, chosenPlan.currency)} for your administrator account). The platform team approves your school once the payment is verified.`,
                    },
                  ].map((o) => {
                    const selected = form.startWithTrial === o.value;
                    return (
                      <label key={String(o.value)} className={cx(styles.plan, selected && styles.planSelected)}>
                        <input
                          type="radio"
                          name="startWithTrial"
                          checked={selected}
                          onChange={() => set('startWithTrial', o.value)}
                          className="sr-only"
                        />
                        <span className={styles.planHead}>
                          <span className={styles.planName}>{o.title}</span>
                          {selected && <Check size={16} aria-hidden="true" />}
                        </span>
                        <span className={styles.planMeta}>{o.text}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className={styles.legendNote}>
                  This plan has no free trial: you pay your first month after registering, and the platform team
                  approves your school once the payment is verified.
                </p>
              )}
            </fieldset>
          )}

          <Button type="submit" variant="primary" block loading={saving} loadingText="Registering…" iconRight={ArrowRight}>
            Register school
          </Button>
          <p className={styles.footer}>Already registered? <Link to="/login">Sign in</Link></p>
        </form>
      </div>
    </AuthLayout>
  );
}

function PlanPrice({ plan }) {
  return (
    <>
      {plan.trialMonths > 0 && <span className={styles.planTrial}>{formatMonths(plan.trialMonths)} free trial available</span>}
      <span className={styles.planPrice}>
        {formatMoney(plan.newUserPriceCents, plan.currency)} <small>per user, first month</small>
      </span>
      <span className={styles.planPrice}>
        {formatMoney(plan.monthlyUserPriceCents, plan.currency)} <small>per user, each month after</small>
      </span>
      <span className={styles.planMeta}>Parents are free. Users added later pay the first-month price once.</span>
      {plan.description && <span className={styles.planMeta}>{plan.description}</span>}
    </>
  );
}

/** The only plan on offer: shown, nothing to choose. */
function PlanSummary({ plan }) {
  return (
    <div className={cx(styles.plan, styles.planSelected)} aria-label={pricingSummary(plan)}>
      <span className={styles.planHead}>
        <span className={styles.planName}>{plan.name}</span>
      </span>
      <PlanPrice plan={plan} />
    </div>
  );
}
