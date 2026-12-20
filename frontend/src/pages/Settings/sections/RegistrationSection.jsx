import { CalendarRange, ClipboardList, Inbox, KeyRound, Layers, UserPlus } from 'lucide-react';
import {
  ADMISSION_FORMAT_TOKENS,
  INITIAL_PASSWORD_MODES,
  INITIAL_PASSWORD_MODE_LABELS,
  REGISTRATION_REQUIREMENTS,
  SCHOOL_PHASES,
  SCHOOL_PHASE_DESCRIPTIONS,
  SCHOOL_PHASE_LABELS,
  SCHOOL_TERMS,
  SCHOOL_TERM_LABELS,
  formatAdmissionNumber,
} from '@smc/shared';
import Card from '../../../components/common/Card.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Select from '../../../components/common/Select.jsx';
import Switch from '../../../components/common/Switch.jsx';
import s from './sections.module.css';

const TOKEN_HELP = { '{CODE}': 'school code', '{YEAR}': 'year', '{YY}': 'short year', '{SEQ}': 'number', '{SEQ:4}': 'number, 4 digits' };

/**
 * Admission and registration options. Saved now; the Students and
 * Admissions modules will use them when they are built.
 */
export default function RegistrationSection({ form, field, update, errors, schoolCode }) {
  const r = form.registration;
  const yearMatch = /\d{4}/.exec(r.academicYear ?? '');
  const example = formatAdmissionNumber(r.admissionNumberFormat, {
    code: schoolCode ?? 'AB01',
    year: yearMatch ? Number(yearMatch[0]) : new Date().getFullYear(),
    seq: 1,
  });

  const toggleRequirement = (key, on) =>
    update('registration.requirements', on ? [...r.requirements, key] : r.requirements.filter((k) => k !== key));

  const togglePhase = (phase, on) =>
    update('phases', SCHOOL_PHASES.filter((p) => (p === phase ? on : form.phases.includes(p))));

  return (
    <div className={s.section}>
      <Card title="School sections" subtitle="The levels your school teaches. Only their grades appear in classes, students and staff." icon={Layers}>
        <div className={s.stack}>
          {SCHOOL_PHASES.map((p) => (
            <Switch
              key={p}
              label={SCHOOL_PHASE_LABELS[p]}
              hint={SCHOOL_PHASE_DESCRIPTIONS[p]}
              checked={form.phases.includes(p)}
              disabled={form.phases.length === 1 && form.phases.includes(p)}
              onChange={(v) => togglePhase(p, v)}
            />
          ))}
          {errors.phases ? <p className={s.error} role="alert">{errors.phases}</p> : (
            <p className={s.hint}>Keep at least one. A section can't be removed while students are in its classes this year. Individual grades can be switched off under Classes &amp; Subjects → Grades &amp; forms.</p>
          )}
        </div>
      </Card>
      <Card title="Sign-in accounts" subtitle="Accounts made when you register staff, students and parents" icon={KeyRound}>
        <div className={s.stack}>
          <Select
            label="First password of new accounts"
            options={INITIAL_PASSWORD_MODES.map((m) => ({ value: m, label: INITIAL_PASSWORD_MODE_LABELS[m] }))}
            {...field('registration.initialPassword')}
          />
          <p className={s.hint}>
            {r.initialPassword === 'surname'
              ? "Easy to guess: anyone who knows a person's surname could sign in as them before they do. The surname is only a temporary password: they must choose their own the first time they sign in."
              : 'A random 12-character password is made for each new account and shown to you once, to hand over privately. They must choose their own the first time they sign in.'}{' '}
            Password resets always make a new random password.
          </p>
        </div>
      </Card>
      <Card title="Student registration" subtitle="Whether new students can be registered, and how they are numbered" icon={UserPlus}>
        <div className={s.stack}>
          <Switch
            label="Student registration is open"
            hint="Turn off to stop new students being registered, e.g. when the school is full."
            checked={r.studentRegistrationOpen}
            onChange={(v) => update('registration.studentRegistrationOpen', v)}
          />
          <Input
            label="Admission number format"
            maxLength={40}
            spellCheck={false}
            autoCapitalize="none"
            {...field('registration.admissionNumberFormat')}
          />
          <div className={s.tokens} aria-label="Insert a code">
            {ADMISSION_FORMAT_TOKENS.map((t) => (
              <button
                key={t}
                type="button"
                className={s.token}
                title={`Add ${TOKEN_HELP[t]}`}
                onClick={() => update('registration.admissionNumberFormat', `${r.admissionNumberFormat}${t}`)}
              >
                {t}
              </button>
            ))}
          </div>
          {!errors['registration.admissionNumberFormat'] && (
            <p className={s.example}>The first student would get <code>{example}</code></p>
          )}
        </div>
      </Card>

      <Card title="Academic year" subtitle="The current year and the term new records start in" icon={CalendarRange}>
        <div className={s.grid2}>
          <Input label="Current academic year" maxLength={20} placeholder={String(new Date().getFullYear())} {...field('registration.academicYear')} />
          <Select
            label="Default school term"
            options={SCHOOL_TERMS.map((t) => ({ value: t, label: SCHOOL_TERM_LABELS[t] }))}
            {...field('registration.defaultTerm')}
          />
        </div>
      </Card>

      <Card title="Registration requirements" subtitle="Documents new students must bring" icon={ClipboardList}>
        <div className={s.stack}>
          <div className={s.checks}>
            {REGISTRATION_REQUIREMENTS.map((req) => (
              <Checkbox
                key={req.key}
                label={req.label}
                checked={r.requirements.includes(req.key)}
                onChange={(e) => toggleRequirement(req.key, e.target.checked)}
              />
            ))}
          </div>
          <Input label="Other requirements" as="textarea" rows={2} maxLength={500} placeholder="e.g. Two pairs of school uniform" {...field('registration.otherRequirements')} />
        </div>
      </Card>

      <Card title="Admission applications" subtitle="Applications from parents who want a place for their child" icon={Inbox}>
        <div className={s.stack}>
          <Switch
            label="Accept applications online"
            hint="Parents will be able to apply for a place once the Admissions module is available."
            checked={r.applications.acceptOnline}
            onChange={(v) => update('registration.applications.acceptOnline', v)}
          />
          <div className={s.grid2}>
            <Input label="Applications open on" type="date" {...field('registration.applications.opensOn')} />
            <Input label="Applications close on" type="date" {...field('registration.applications.closesOn')} />
          </div>
          <Input
            label="Instructions for applicants"
            as="textarea"
            rows={3}
            maxLength={1000}
            placeholder="e.g. Interviews take place in the first week of December."
            {...field('registration.applications.instructions')}
          />
          <Switch
            label="Acknowledge applications automatically"
            hint="Send applicants a confirmation that their application was received."
            checked={r.applications.autoAcknowledge}
            onChange={(v) => update('registration.applications.autoAcknowledge', v)}
          />
        </div>
      </Card>
    </div>
  );
}
