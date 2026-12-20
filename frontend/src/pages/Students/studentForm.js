// Form state for registering / editing a student. Inputs want strings, so
// nulls become '' here; the shared zod schemas turn '' back into null.
import { STUDENT_MEDICAL_FIELDS } from '@smc/shared';
import { todayIso } from '../../utils/format.js';

let keySeq = 0;
const nextKey = () => `g${(keySeq += 1)}`;

export const STEPS = [
  { key: 'personal', label: '1. Personal' },
  { key: 'admission', label: '2. Admission & class' },
  { key: 'guardians', label: '3. Parents & guardians' },
  { key: 'medical', label: '4. Medical' },
];

/** Which step shows each field (by path prefix), so errors can point to it. */
const STEP_FIELDS = {
  personal: ['firstName', 'middleName', 'lastName', 'gender', 'dateOfBirth', 'nationality', 'nationalId', 'birthCertNumber', 'address', 'photo'],
  admission: ['admissionNumber', 'admissionDate', 'previousSchool', 'status', 'placement', 'accountEmail'],
  guardians: ['guardians'],
  medical: STUDENT_MEDICAL_FIELDS,
};
export function stepForPath(path) {
  return Object.keys(STEP_FIELDS).find((k) => STEP_FIELDS[k].some((p) => path === p || path.startsWith(`${p}.`))) ?? null;
}

export function emptyGuardian(first = false) {
  return {
    key: nextKey(),
    firstName: '', lastName: '', relationship: '', phone: '', altPhone: '',
    email: '', address: '', occupation: '',
    isPrimary: first, isEmergencyContact: first, createAccount: true,
  };
}

const s = (v) => v ?? '';

export function emptyForm(options) {
  return {
    firstName: '', middleName: '', lastName: '', gender: '', dateOfBirth: '',
    nationality: '', nationalId: '', birthCertNumber: '', address: '',
    admissionNumber: '', admissionDate: todayIso(), previousSchool: '', status: 'active', accountEmail: '',
    placement: { academicYear: options?.currentAcademicYear ?? String(new Date().getFullYear()), levelId: '', stream: '' },
    medicalConditions: '', allergies: '', medication: '', medicalNotes: '',
    guardians: [emptyGuardian(true)],
  };
}

/** A student from GET /students/:id -> form state. */
export function formFromStudent(st) {
  return {
    firstName: s(st.firstName), middleName: s(st.middleName), lastName: s(st.lastName), gender: s(st.gender),
    dateOfBirth: s(st.dateOfBirth), nationality: s(st.nationality), nationalId: s(st.nationalId),
    birthCertNumber: s(st.birthCertNumber), address: s(st.address),
    admissionNumber: s(st.admissionNumber), admissionDate: s(st.admissionDate), previousSchool: s(st.previousSchool),
    status: ['active', 'suspended'].includes(st.status) ? st.status : 'active',
    placement: null,
    ...Object.fromEntries(STUDENT_MEDICAL_FIELDS.map((k) => [k, s(st.medical?.[k])])),
    guardians: st.guardians.map((g) => ({
      key: g.id, id: g.id, firstName: s(g.firstName), lastName: s(g.lastName), relationship: s(g.relationship),
      phone: s(g.phone), altPhone: s(g.altPhone), email: s(g.email), address: s(g.address), occupation: s(g.occupation),
      isPrimary: g.isPrimary, isEmergencyContact: g.isEmergencyContact,
    })),
  };
}

/**
 * Form state -> POST/PUT body. `photo`: undefined = unchanged, null = remove,
 * data URL = new. Medical fields only when the user may set them.
 */
export function toPayload(form, { editing, photo, canMedical }) {
  const { placement, guardians, ...rest } = form;
  const body = {
    ...rest,
    guardians: guardians.map(({ key, ...g }) => g),
    ...(editing ? {} : { placement }),
    ...(photo !== undefined ? { photo } : {}),
  };
  if (!canMedical) for (const k of STUDENT_MEDICAL_FIELDS) delete body[k];
  return body;
}

/** Years from an ISO birth date, e.g. "12 years". */
export function ageFrom(iso, now = new Date()) {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  let years = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) years -= 1;
  return years >= 0 ? `${years} year${years === 1 ? '' : 's'}` : null;
}
