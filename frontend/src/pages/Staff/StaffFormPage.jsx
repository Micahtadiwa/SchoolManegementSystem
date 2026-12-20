import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, Briefcase, Phone, RotateCcw, Save, UserPlus, UserRound } from 'lucide-react';
import {
  EDITABLE_STAFF_STATUSES,
  EMERGENCY_RELATIONSHIPS,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABELS,
  GENDERS,
  GENDER_LABELS,
  STAFF_PHOTO,
  STAFF_STATUS_LABELS,
  STAFF_TITLES,
  STAFF_TYPES,
  STAFF_TYPE_LABELS,
  staffCreateSchema,
  staffFullName,
  staffUpdateSchema,
  zodErrorPaths,
} from '@smc/shared';
import { staffService } from '../../services/staffService.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ImageUpload from '../../components/common/ImageUpload.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import NewAccountsModal from '../../components/accounts/NewAccountsModal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { roleHelp, staffRoleOptions } from './staffRoles.js';
import { SECTIONS, emptyStaffForm, formFromStaff, sectionForPath, toStaffPayload } from './staffForm.js';
import { departmentOptions, refreshStaffOptions, useStaffOptions } from './useStaffOptions.js';
import styles from './StaffFormPage.module.css';

/**
 * StaffForm: register a staff member (/teachers/new) or edit one
 * (/teachers/:id/edit), in three sections. The sign-in account, teaching
 * assignments and documents are managed on the profile.
 */
export default function StaffFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { options, error: optionsError, reload } = useStaffOptions();
  const { user } = useAuth();

  const [staff, setStaff] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(editing ? null : emptyStaffForm());
  const [photo, setPhoto] = useState(undefined);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState('personal');
  const [registered, setRegistered] = useState(null);
  const initial = useRef(form);

  useEffect(() => {
    if (!editing) return undefined;
    let cancelled = false;
    staffService.get(id).then(
      (s) => {
        if (cancelled) return;
        const f = formFromStaff(s);
        setStaff(s);
        setForm(f);
        initial.current = f;
      },
      (err) => !cancelled && setLoadError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [editing, id]);

  // Preview of the number the API will give when none is typed.
  const date = useDebouncedValue(form?.employmentDate ?? '', 400);
  const [nextNumber, setNextNumber] = useState(null);
  useEffect(() => {
    if (editing) return undefined;
    let cancelled = false;
    staffService.nextStaffNumber(date || undefined).then((n) => !cancelled && setNextNumber(n), () => {});
    return () => {
      cancelled = true;
    };
  }, [editing, date]);

  const dirty = form && (JSON.stringify(form) !== JSON.stringify(initial.current) || photo !== undefined);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const field = (key) => ({ value: form[key] ?? '', error: errors[key], onChange: (e) => update(key, e.target.value) });
  const errorCount = (key) => Object.keys(errors).filter((p) => errors[p] && sectionForPath(p) === key).length;
  const index = SECTIONS.findIndex((s) => s.key === section);

  function showErrors(errs) {
    setErrors(errs);
    const first = SECTIONS.find((s) => Object.keys(errs).some((p) => sectionForPath(p) === s.key));
    if (first) setSection(first.key);
    setStatus({ type: 'error', text: 'Please fix the highlighted fields.' });
  }

  async function onSubmit(e) {
    e.preventDefault();
    setStatus(null);
    const payload = toStaffPayload(form, photo);
    const check = (editing ? staffUpdateSchema : staffCreateSchema).safeParse(payload);
    if (!check.success) return showErrors(zodErrorPaths(check.error));
    // Every new staff member is considered for a sign-in account: a role, or "No sign-in account" on purpose.
    if (!editing && !form.systemAccess) return showErrors({ systemAccess: 'Choose their system role, or "No sign-in account"' });
    setSaving(true);
    try {
      if (editing) {
        await staffService.update(id, payload);
        initial.current = form;
        navigate(`/teachers/${id}`, { state: { notice: 'Changes saved.' } });
      } else {
        const created = await staffService.create(payload);
        initial.current = form;
        refreshStaffOptions();
        const made = created.accounts?.[0]?.status === 'created';
        const next = { pathname: `/teachers/${created.id}`, state: { notice: `Registered with staff number ${created.staffNumber}.${made ? ' Their sign-in account is ready.' : ''}${form.staffType === 'teaching' ? ' Assign subjects and classes next.' : ''}` } };
        if (created.accounts?.length && created.accounts[0].status !== 'not_requested') {
          setRegistered({ ...created, next });
          setSaving(false);
        } else {
          navigate(next.pathname, { state: next.state });
        }
      }
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      if (Object.keys(fe).length) showErrors(fe);
      else setStatus({ type: 'error', text: err.message });
      setSaving(false);
    }
  }

  const back = editing ? `/teachers/${id}` : '/teachers/directory';
  const header = (
    <PageHeader
      icon={editing ? UserRound : UserPlus}
      eyebrow={<Link to={back} className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> {editing ? 'Back to profile' : 'Staff directory'}</Link>}
      title={editing ? 'Edit staff member' : 'Register a staff member'}
      description={editing && staff ? `${staffFullName(staff)} · ${staff.staffNumber}` : 'Personal details, contacts and employment information.'}
    />
  );

  const failed = loadError ?? optionsError;
  if (failed) {
    return (
      <div className={styles.page}>
        {header}
        <Notification type="error" title="Could not load the form">{failed.message}</Notification>
        <div><Button icon={RotateCcw} onClick={() => (loadError ? window.location.reload() : reload())}>Try again</Button></div>
      </div>
    );
  }
  if (!form || !options) return <LoadingSpinner block label="Loading…" />;

  const contractual = form.employmentType !== 'permanent';
  return (
    <div className={styles.page}>
      {header}
      {status && <Notification type={status.type} onClose={() => setStatus(null)}>{status.text}</Notification>}

      <Tabs
        label="Form sections"
        idPrefix="staff-step"
        tabs={SECTIONS.map((s) => ({ ...s, badge: errorCount(s.key) ? String(errorCount(s.key)) : null }))}
        value={section}
        onChange={setSection}
      />

      <form id="staff-form" onSubmit={onSubmit} noValidate className={styles.form} role="tabpanel" aria-labelledby={`staff-step-${section}`}>
        {section === 'personal' && (
          <Card title="Personal information" icon={UserRound}>
            <div className={styles.personal}>
              <ImageUpload
                label="Photograph"
                hint="A clear head-and-shoulders photo for the staff ID."
                value={photo !== undefined ? photo : staff?.photoUrl ?? null}
                onChange={setPhoto}
                error={errors.photo}
                maxPx={STAFF_PHOTO.maxPx}
                maxBytes={STAFF_PHOTO.maxBytes}
                photo
              />
              <div className={styles.fields}>
                <div className={styles.grid3}>
                  <Input
                    label="Staff number"
                    required={editing}
                    maxLength={30}
                    placeholder={editing ? '' : nextNumber ?? 'Given automatically'}
                    hint={editing ? 'Must be unique in the school' : nextNumber ? `Leave empty to use ${nextNumber}` : 'Leave empty to number automatically'}
                    {...field('staffNumber')}
                  />
                  <div>
                    <Input label="Title" maxLength={20} list="staff-titles" placeholder="e.g. Mrs" {...field('title')} />
                    <datalist id="staff-titles">{STAFF_TITLES.map((t) => <option key={t} value={t} />)}</datalist>
                  </div>
                  <Select label="Gender" required placeholder="Choose" options={GENDERS.map((g) => ({ value: g, label: GENDER_LABELS[g] }))} {...field('gender')} />
                </div>
                <div className={styles.grid3}>
                  <Input label="First name" required maxLength={100} autoComplete="off" {...field('firstName')} />
                  <Input label="Middle name" maxLength={100} autoComplete="off" {...field('middleName')} />
                  <Input label="Surname" required maxLength={100} autoComplete="off" {...field('lastName')} />
                </div>
                <div className={styles.grid3}>
                  <Input label="Date of birth" type="date" max={new Date().toISOString().slice(0, 10)} {...field('dateOfBirth')} />
                  <Input label="National ID" maxLength={50} {...field('nationalId')} />
                </div>
              </div>
            </div>
          </Card>
        )}

        {section === 'contact' && (
          <>
            <Card title="Contact details" icon={Phone}>
              <div className={styles.fields}>
                <div className={styles.grid3}>
                  <Input label="Phone number" required type="tel" maxLength={50} {...field('phone')} />
                  <Input label="Alternative phone" type="tel" maxLength={50} {...field('altPhone')} />
                  <Input label="Email" type="email" hint="Also used for a sign-in account" {...field('email')} />
                </div>
                <Input label="Residential address" maxLength={500} {...field('address')} />
              </div>
            </Card>
            <Card title="Emergency contact" subtitle="Who to call if something happens at work">
              <div className={styles.grid3}>
                <Input label="Name" maxLength={150} {...field('emergencyContactName')} />
                <div>
                  <Input label="Relationship" maxLength={30} list="emergency-relationships" {...field('emergencyContactRelationship')} />
                  <datalist id="emergency-relationships">{EMERGENCY_RELATIONSHIPS.map((r) => <option key={r} value={r} />)}</datalist>
                </div>
                <Input label="Phone number" type="tel" maxLength={50} {...field('emergencyContactPhone')} />
              </div>
            </Card>
          </>
        )}

        {section === 'employment' && (
          <Card title="Employment information" icon={Briefcase}>
            <div className={styles.fields}>
              <SegmentedControl
                label="Employee type"
                options={STAFF_TYPES.map((t) => ({ value: t, label: t === 'teaching' ? 'Teaching' : 'Non-teaching (support)' }))}
                value={form.staffType}
                onChange={(v) => {
                  update('staffType', v);
                  // Roles follow the employee type: teaching staff default to Teacher, others must be chosen.
                  if (!editing) update('systemAccess', v === 'teaching' ? 'teacher' : '');
                }}
              />
              {errors.staffType && <p className={styles.error} role="alert">{errors.staffType}</p>}
              <div className={styles.grid3}>
                <Select label="Department" placeholder="No department" options={departmentOptions(options.departments, staff?.department?.id)} {...field('departmentId')} hint={options.departments.length ? undefined : 'Set up departments under Teachers & Staff → Departments'} />
                <Input label="Job title" required maxLength={100} placeholder={form.staffType === 'teaching' ? 'e.g. Mathematics teacher' : 'e.g. Accounts clerk'} {...field('jobTitle')} />
                <Select
                  label="Employment status"
                  options={EDITABLE_STAFF_STATUSES.map((s) => ({ value: s, label: STAFF_STATUS_LABELS[s] }))}
                  disabled={Boolean(staff?.archivedAt)}
                  hint={staff?.archivedAt ? 'Former staff: restore them to change this' : undefined}
                  {...field('status')}
                />
              </div>
              <div className={styles.grid3}>
                <Input label="Employment date" required type="date" {...field('employmentDate')} />
                <Select label="Employment type" options={EMPLOYMENT_TYPES.map((t) => ({ value: t, label: EMPLOYMENT_TYPE_LABELS[t] }))} {...field('employmentType')} />
              </div>
              {contractual && (
                <div className={styles.grid3}>
                  <Input label="Contract start date" type="date" {...field('contractStart')} />
                  <Input label="Contract end date" type="date" required={form.employmentType === 'contract'} {...field('contractEnd')} />
                </div>
              )}
              <Input label="Qualifications" as="textarea" rows={2} maxLength={500} placeholder="e.g. BSc Mathematics, PGDE" {...field('qualifications')} />
              {!editing && (
                <div className={styles.grid3}>
                  <Select
                    label="System role"
                    required
                    placeholder="Choose a role"
                    options={[
                      ...staffRoleOptions(form.staffType, user.accountRole ?? user.role),
                      { value: 'none', label: 'No sign-in account', group: 'No access' },
                    ]}
                    hint={
                      form.systemAccess && form.systemAccess !== 'none'
                        ? `${roleHelp(form.systemAccess)} ${form.email ? `They sign in with the school code, ${form.email} and a temporary password shown after saving.` : 'Add an email under Contact details to create the account now; without one, create it later on the profile.'}`
                        : form.systemAccess === 'none'
                          ? 'No account now. You can give them one later on the profile.'
                          : 'What they can do in the system. The job title never grants access by itself.'
                    }
                    {...field('systemAccess')}
                  />
                  <Select
                    label="Account status"
                    options={[
                      { value: 'active', label: 'Active: can sign in now' },
                      { value: 'inactive', label: 'Inactive: switched off for now' },
                    ]}
                    disabled={!form.systemAccess || form.systemAccess === 'none'}
                    hint="Inactive accounts can be switched on later in User Accounts or on the profile."
                    {...field('accountStatus')}
                  />
                </div>
              )}
              <p className={styles.note}>
                {STAFF_TYPE_LABELS[form.staffType]}: the job title is their designation at work. What they can do in the system is set by the role of their sign-in account{editing ? ' (on the profile)' : ''}.
              </p>
            </div>
          </Card>
        )}
      </form>

      <div className={styles.actionBar}>
        <Button variant="ghost" to={back} disabled={saving}>Cancel</Button>
        <div className={styles.actionButtons}>
          {index > 0 && <Button icon={ArrowLeft} onClick={() => setSection(SECTIONS[index - 1].key)}>Back</Button>}
          {index < SECTIONS.length - 1 && <Button iconRight={ArrowRight} onClick={() => setSection(SECTIONS[index + 1].key)}>Next</Button>}
          <Button type="submit" form="staff-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">
            {editing ? 'Save changes' : 'Register staff member'}
          </Button>
        </div>
      </div>

      <NewAccountsModal
        open={Boolean(registered)}
        title="Staff member registered"
        summary={registered ? `Staff number ${registered.staffNumber}.` : undefined}
        accounts={registered?.accounts}
        schoolCode={registered?.schoolCode}
        onClose={() => navigate(registered.next.pathname, { state: registered.next.state })}
      />
    </div>
  );
}
