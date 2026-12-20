// Form state for the Settings page: the API's settings object with every
// null turned into '' (inputs want strings), plus helpers to read/write
// nested fields by path ('appearance.light.sidebar') and to build the payload.
import { BookOpen, Building2, FileText, LogIn, Mail, Palette, UserPlus } from 'lucide-react';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_CONTACT,
  DEFAULT_DOCUMENTS,
  DEFAULT_LOGIN_PAGE,
  DEFAULT_REGISTRATION,
  DEFAULT_SCHOOL_PHASES,
  DEFAULT_TEACHING_SETTINGS,
  withDefaults,
} from '@smc/shared';

export const TABS = [
  { key: 'identity', label: 'School identity', icon: Building2, description: 'Name, logo, motto, favicon' },
  { key: 'appearance', label: 'Appearance', icon: Palette, description: 'Colours, theme and font' },
  { key: 'login', label: 'Sign-in page', icon: LogIn, description: 'Welcome text and background' },
  { key: 'contact', label: 'Contact details', icon: Mail, description: 'Phones, email, web and social' },
  { key: 'registration', label: 'Registration', icon: UserPlus, description: 'Sections, admissions, academic year' },
  { key: 'documents', label: 'Documents', icon: FileText, description: 'Report cards, receipts, letters' },
  { key: 'academic', label: 'Academic structure', icon: BookOpen, description: 'Teaching models and teaching rules' },
];

/** Which tab shows each field (by path prefix), so errors can point to it. */
const TAB_FIELDS = {
  identity: ['name', 'motto', 'description', 'registrationNumber', 'headName', 'currency', 'logoUrl', 'images.logo', 'images.favicon'],
  appearance: ['appearance'],
  login: ['loginPage', 'images.loginLogo', 'images.loginBackground'],
  contact: ['address', 'phone', 'email', 'contact'],
  registration: ['registration', 'phases'],
  documents: ['documents'],
  academic: ['teaching'],
};

export function tabForPath(path) {
  for (const [tab, prefixes] of Object.entries(TAB_FIELDS)) {
    if (prefixes.some((p) => path === p || path.startsWith(`${p}.`))) return tab;
  }
  return null;
}

/** { identity: 2, … } number of errors on each tab. */
export function errorCountByTab(errors) {
  const out = {};
  for (const [path, msg] of Object.entries(errors)) {
    if (!msg) continue;
    const tab = tabForPath(path);
    if (tab) out[tab] = (out[tab] ?? 0) + 1;
  }
  return out;
}

const nullsToEmpty = (v) => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return [...v];
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nullsToEmpty(x)]));
  return v;
};

const PLAIN_FIELDS = ['name', 'motto', 'description', 'registrationNumber', 'address', 'phone', 'email', 'logoUrl', 'headName', 'currency'];

/** API settings -> form state. */
export function toForm(settings) {
  const s = settings ?? {};
  return nullsToEmpty({
    ...Object.fromEntries(PLAIN_FIELDS.map((k) => [k, s[k] ?? ''])),
    appearance: withDefaults(DEFAULT_APPEARANCE, s.appearance),
    loginPage: withDefaults(DEFAULT_LOGIN_PAGE, s.loginPage),
    contact: withDefaults(DEFAULT_CONTACT, s.contact),
    registration: withDefaults(DEFAULT_REGISTRATION, s.registration),
    documents: withDefaults(DEFAULT_DOCUMENTS, s.documents),
    phases: s.phases?.length ? s.phases : [...DEFAULT_SCHOOL_PHASES],
    teaching: withDefaults(DEFAULT_TEACHING_SETTINGS, s.teaching),
  });
}

/**
 * Form state + changed images -> PUT /settings body. Empty strings are sent
 * as they are: the API's schema turns them into null.
 * images: { logo: dataUrl | null } only for images that changed.
 */
export function toPayload(form, images) {
  const changed = Object.fromEntries(Object.entries(images).filter(([, v]) => v !== undefined));
  return {
    ...form,
    appearance: { ...form.appearance, preset: form.appearance.preset || null },
    ...(Object.keys(changed).length ? { images: changed } : {}),
  };
}

export const sameForm = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function getIn(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** Immutable set: setIn({ a: { b: 1 } }, 'a.b', 2) -> { a: { b: 2 } } */
export function setIn(obj, path, value) {
  const [head, ...rest] = path.split('.');
  return { ...obj, [head]: rest.length ? setIn(obj?.[head] ?? {}, rest.join('.'), value) : value };
}

const emptyToNull = (v) => {
  if (v === '') return null;
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, emptyToNull(x)]));
  return v;
};

/** Form state -> a settings-shaped object (blanks as null), for previews. */
export const formToSettings = (form) => emptyToNull(form);
