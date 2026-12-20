import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, GraduationCap, HeartPulse, RotateCcw, Save, UserPlus } from 'lucide-react';
import {
  EDITABLE_STUDENT_STATUSES,
  GENDERS,
  GENDER_LABELS,
  STUDENT_PHOTO,
  STUDENT_STATUS_LABELS,
  canSeeStudentMedical,
  studentCreateSchema,
  studentUpdateSchema,
  zodErrorPaths,
} from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { studentService } from '../../services/studentService.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ImageUpload from '../../components/common/ImageUpload.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Select from '../../components/common/Select.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import NewAccountsModal from '../../components/accounts/NewAccountsModal.jsx';
import GuardianEditor from './components/GuardianEditor.jsx';
import PlacementFields from './components/PlacementFields.jsx';
import { STEPS, emptyForm, formFromStudent, stepForPath, toPayload } from './studentForm.js';
import { clearStudentOptions, useStudentOptions } from './useStudentOptions.js';
import styles from './StudentFormPage.module.css';

/** Register a new student (/students/new) or edit one (/students/:id/edit). Admins only. */
export default function StudentFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const canMedical = canSeeStudentMedical(user.role);
  const steps = useMemo(() => STEPS.filter((s) => s.key !== 'medical' || canMedical), [canMedical]);

  const { options, error: optionsError, reload: reloadOptions } = useStudentOptions();
  const [student, setStudent] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(null);
  const [photo, setPhoto] = useState(undefined); // undefined = unchanged
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState('personal');
  const [registered, setRegistered] = useState(null);
  const initial = useRef(null);

  // Load the student (edit) or start an empty form once the options are in (new).
  useEffect(() => {
    if (editing) {
      let cancelled = false;
      studentService.get(id).then(
        (s) => {
          if (cancelled) return;
          const f = formFromStudent(s);
          setStudent(s);
          setForm(f);
          initial.current = f;
        },
        (err) => !cancelled && setLoadError(err),
      );
      return () => {
        cancelled = true;
      };
    }
    if (options && !form) {
      const f = emptyForm(options);
      setForm(f);
      initial.current = f;
    }
    return undefined;
  }, [editing, id, options, form]);

  // Preview of the number the API will give (new students without a typed number).
  const year = useDebouncedValue(form?.placement?.academicYear ?? '', 500);
  const [nextNumber, setNextNumber] = useState(null);
  useEffect(() => {
    if (editing || !year) return undefined;
    let cancelled = false;
    studentService.nextAdmissionNumber(year).then((n) => !cancelled && setNextNumber(n), () => !cancelled && setNextNumber(null));
    return () => {
      cancelled = true;
    };
  }, [editing, year]);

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
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(next)) if (k === key || k.startsWith(`${key}.`)) delete next[k];
      return next;
    });
  };
  const field = (key) => ({ value: form[key] ?? '', error: errors[key], onChange: (e) => update(key, e.target.value) });

  const errorCount = (key) => Object.keys(errors).filter((p) => stepForPath(p) === key).length;
  const stepIndex = steps.findIndex((s) => s.key === step);

  function showErrors(errs) {
    setErrors(errs);
    const first = steps.find((s) => Object.keys(errs).some((p) => stepForPath(p) === s.key));
    if (first) setStep(first.key);
    setStatus({ type: 'error', text: 'Please fix the highlighted fields.' });
  }

  async function onSubmit(e) {
    e.preventDefault();
    setStatus(null);
    const payload = toPayload(form, { editing, photo, canMedical });
    const check = (editing ? studentUpdateSchema : studentCreateSchema).safeParse(payload);
    if (!check.success) return showErrors(zodErrorPaths(check.error));

    setSaving(true);
    try {
      if (editing) {
        await studentService.update(id, payload);
        initial.current = form;
        navigate(`/students/${id}`, { state: { notice: 'Changes saved.' } });
      } else {
        const created = await studentService.create(payload);
        clearStudentOptions(); // a new year or stream may now exist
        initial.current = form;
        // Show the sign-in accounts made with the registration once, then open the profile.
        setRegistered(created);
        setSaving(false);
      }
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      if (Object.keys(fe).length) showErrors(fe);
      else setStatus({ type: 'error', text: err.message });
      setSaving(false);
    }
  }

  const title = editing ? 'Edit student' : 'Register a student';
  const back = editing ? `/students/${id}` : '/students';
  const header = (
    <PageHeader
      icon={editing ? GraduationCap : UserPlus}
      eyebrow={<Link to={back} className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> {editing ? 'Back to profile' : 'Students'}</Link>}
      title={title}
      description={editing && student ? `${student.firstName} ${student.lastName} · ${student.admissionNumber}` : 'Personal details, class, parents and guardians, and medical information.'}
    />
  );

  const failed = loadError ?? (!editing && optionsError);
  if (failed) {
    return (
      <div className={styles.page}>
        {header}
        <Notification type="error" title={editing ? 'Could not load the student' : 'Could not load the form'}>{failed.message}</Notification>
        <div><Button icon={RotateCcw} onClick={() => (editing ? window.location.reload() : reloadOptions())}>Try again</Button></div>
      </div>
    );
  }
  if (!form) return <LoadingSpinner block label="Loading…" />;

  if (!editing && options && !options.registrationOpen) {
    return (
      <div className={styles.page}>
        {header}
        <Notification type="warning" title="Student registration is closed">
          New students can't be registered right now. An admin can open registration in Settings → Registration.
        </Notification>
      </div>
    );
  }

  const photoValue = photo !== undefined ? photo : student?.photoUrl ?? null;

  return (
    <div className={styles.page}>
      {header}
      {status && <Notification type={status.type} onClose={() => setStatus(null)}>{status.text}</Notification>}

      <Tabs
        label="Registration steps"
        idPrefix="student-step"
        tabs={steps.map((s) => ({ ...s, badge: errorCount(s.key) ? String(errorCount(s.key)) : null }))}
        value={step}
        onChange={setStep}
      />

      <form id="student-form" onSubmit={onSubmit} noValidate className={styles.form} role="tabpanel" aria-labelledby={`student-step-${step}`}>
        {step === 'personal' && (
          <Card title="Personal information" icon={UserPlus}>
            <div className={styles.personal}>
              <ImageUpload
                label="Student photograph"
                hint="A clear head-and-shoulders photo."
                value={photoValue}
                onChange={setPhoto}
                error={errors.photo}
                maxPx={STUDENT_PHOTO.maxPx}
                maxBytes={STUDENT_PHOTO.maxBytes}
                photo
              />
              <div className={styles.fields}>
                <div className={styles.grid3}>
                  <Input label="First name" required maxLength={100} autoComplete="off" {...field('firstName')} />
                  <Input label="Middle name" maxLength={100} autoComplete="off" {...field('middleName')} />
                  <Input label="Surname" required maxLength={100} autoComplete="off" {...field('lastName')} />
                </div>
                <div className={styles.grid3}>
                  <Select label="Gender" required placeholder="Choose" options={GENDERS.map((g) => ({ value: g, label: GENDER_LABELS[g] }))} {...field('gender')} />
                  <Input label="Date of birth" required type="date" max={new Date().toISOString().slice(0, 10)} {...field('dateOfBirth')} />
                  <Input label="Nationality" maxLength={60} placeholder="e.g. Zimbabwean" {...field('nationality')} />
                </div>
                <div className={styles.grid3}>
                  <Input label="National ID" hint="Optional" maxLength={50} {...field('nationalId')} />
                  <Input label="Birth certificate number" hint="Optional" maxLength={50} {...field('birthCertNumber')} />
                  <Input label="Home address" maxLength={500} {...field('address')} />
                </div>
              </div>
            </div>
          </Card>
        )}

        {step === 'admission' && (
          <>
            <Card title="Admission" icon={GraduationCap}>
              <div className={styles.fields}>
                <div className={styles.grid3}>
                  <Input
                    label="Admission number"
                    required={editing}
                    maxLength={30}
                    placeholder={editing ? '' : nextNumber ?? 'Given automatically'}
                    hint={editing ? 'Must be unique in the school' : nextNumber ? `Leave empty to use ${nextNumber}` : 'Leave empty to number automatically'}
                    {...field('admissionNumber')}
                  />
                  <Input label="Admission date" required type="date" {...field('admissionDate')} />
                  <Select
                    label="Student status"
                    options={EDITABLE_STUDENT_STATUSES.map((s) => ({ value: s, label: STUDENT_STATUS_LABELS[s] }))}
                    disabled={Boolean(student?.archivedAt)}
                    hint={student?.archivedAt ? 'Archived: restore the student to change this' : undefined}
                    {...field('status')}
                  />
                </div>
                <Input label="Previous school" maxLength={150} {...field('previousSchool')} />
                {!editing && (
                  <Input
                    label="Student's login email"
                    type="email"
                    maxLength={254}
                    hint="Optional. With the student's own email, their sign-in account is created with the registration. Leave empty to add one later on the profile."
                    {...field('accountEmail')}
                  />
                )}
              </div>
            </Card>
            {editing ? (
              <Card title="Class">
                <p className={styles.note}>
                  {student?.currentClass ? `${student.currentClass.name} · ${student.currentClass.academicYear}. ` : 'No class yet. '}
                  To change the class, use <strong>Transfer class</strong> on the student's profile so the move is kept in their history.
                </p>
              </Card>
            ) : (
              <Card title="Class allocation" subtitle="Grade 1–7 (primary) or Form 1–6 (secondary), with an optional stream">
                <PlacementFields
                  value={form.placement}
                  onChange={(k, v) => update('placement', { ...form.placement, [k]: v })}
                  errors={errors}
                  prefix="placement."
                  options={options}
                />
              </Card>
            )}
          </>
        )}

        {step === 'guardians' && (
          <GuardianEditor guardians={form.guardians} onChange={(g) => update('guardians', g)} errors={errors} />
        )}

        {step === 'medical' && canMedical && (
          <Card title="Medical information" subtitle="Only admins and teachers can see this" icon={HeartPulse}>
            <div className={styles.fields}>
              <Input label="Known medical conditions" as="textarea" rows={2} maxLength={1000} placeholder="e.g. Asthma" {...field('medicalConditions')} />
              <div className={styles.grid2}>
                <Input label="Allergies" as="textarea" rows={2} maxLength={500} placeholder="e.g. Peanuts, penicillin" {...field('allergies')} />
                <Input label="Medication" as="textarea" rows={2} maxLength={500} placeholder="e.g. Inhaler, as needed" {...field('medication')} />
              </div>
              <Input label="Special medical instructions" as="textarea" rows={3} maxLength={1000} placeholder="What staff should do in an emergency" {...field('medicalNotes')} />
            </div>
          </Card>
        )}
      </form>

      <div className={styles.actionBar}>
        <div className={styles.actionButtons}>
          <Button variant="ghost" to={back} disabled={saving}>Cancel</Button>
        </div>
        <div className={styles.actionButtons}>
          {stepIndex > 0 && <Button icon={ArrowLeft} onClick={() => setStep(steps[stepIndex - 1].key)}>Back</Button>}
          {stepIndex < steps.length - 1 && <Button iconRight={ArrowRight} onClick={() => setStep(steps[stepIndex + 1].key)}>Next</Button>}
          <Button type="submit" form="student-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">
            {editing ? 'Save changes' : 'Register student'}
          </Button>
        </div>
      </div>

      <NewAccountsModal
        open={Boolean(registered)}
        title="Student registered"
        summary={registered ? `Admission number ${registered.admissionNumber}.` : undefined}
        accounts={registered?.accounts}
        schoolCode={registered?.schoolCode}
        onClose={() => navigate(`/students/${registered.id}`, { state: { notice: `Registered with admission number ${registered.admissionNumber}.` } })}
      />
    </div>
  );
}
