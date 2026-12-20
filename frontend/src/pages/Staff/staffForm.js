// Form state for registering / editing a staff member. Inputs want strings,
// so nulls become '' here; the shared zod schemas turn '' back into null.
import { todayIso } from '../../utils/format.js';

export const SECTIONS = [
  { key: 'personal', label: '1. Personal' },
  { key: 'contact', label: '2. Contact & emergency' },
  { key: 'employment', label: '3. Employment' },
];

const FIELDS = {
  personal: ['staffNumber', 'title', 'firstName', 'middleName', 'lastName', 'gender', 'dateOfBirth', 'nationalId', 'photo'],
  contact: ['phone', 'altPhone', 'email', 'address', 'emergencyContactName', 'emergencyContactRelationship', 'emergencyContactPhone'],
  employment: ['staffType', 'departmentId', 'jobTitle', 'qualifications', 'employmentDate', 'employmentType', 'contractStart', 'contractEnd', 'status', 'systemAccess', 'accountStatus'],
};
export const sectionForPath = (path) => Object.keys(FIELDS).find((k) => FIELDS[k].includes(path.split('.')[0])) ?? null;

const ACCOUNT_KEYS = ['systemAccess', 'accountStatus'];
const KEYS = Object.values(FIELDS).flat().filter((k) => k !== 'photo' && !ACCOUNT_KEYS.includes(k));

export function emptyStaffForm() {
  const f = Object.fromEntries(KEYS.map((k) => [k, '']));
  // New staff get a sign-in account: Teacher for teaching staff; non-teaching staff need a role chosen (or "none").
  return { ...f, staffType: 'teaching', employmentType: 'permanent', status: 'active', employmentDate: todayIso(), systemAccess: 'teacher', accountStatus: 'active' };
}

export function formFromStaff(s) {
  const f = Object.fromEntries(KEYS.map((k) => [k, s[k] ?? '']));
  return { ...f, departmentId: s.department?.id ?? '', status: s.status === 'left' ? 'active' : s.status };
}

/** photo: undefined = unchanged, null = remove, data URL = new. */
export function toStaffPayload(form, photo) {
  const { systemAccess, accountStatus, ...rest } = form;
  return {
    ...rest,
    ...(systemAccess ? { systemAccess } : {}),
    ...(accountStatus ? { accountActive: accountStatus === 'active' } : {}),
    ...(photo !== undefined ? { photo } : {}),
  };
}
