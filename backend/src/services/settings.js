// A school's settings as the API shows them. Identity and contact fields live
// on School; motto, head, currency, description, registration number and the
// branding sections (JSON) on SchoolSettings; branding images in SchoolAsset.
// All of them are per school.
import {
  DEFAULT_APPEARANCE,
  DEFAULT_CONTACT,
  DEFAULT_DOCUMENTS,
  DEFAULT_TEACHING_SETTINGS,
  DEFAULT_LOGIN_PAGE,
  DEFAULT_REGISTRATION,
  appearanceSchema,
  contactSchema,
  documentBrandingSchema,
  teachingSettingsSchema,
  loginPageSchema,
  SCHOOL_PHASES,
  SCHOOL_PHASE_LABELS,
  registrationSettingsSchema,
  withDefaults,
} from '@smc/shared';
import { conflict } from '../lib/errors.js';
import { getActiveYear } from './academics.js';
import { decodeDataUrl } from '../lib/files.js';

const SCHOOL_FIELDS = ['name', 'address', 'phone', 'email', 'logoUrl'];
const SETTINGS_FIELDS = [
  'motto', 'headName', 'currency', 'description', 'registrationNumber',
  'appearance', 'loginPage', 'contact', 'registration', 'documents', 'phases', 'teaching',
];

/** Branding JSON sections: stored value -> defaults filled in; anything invalid falls back to defaults. */
const SECTIONS = {
  appearance: [appearanceSchema, DEFAULT_APPEARANCE],
  loginPage: [loginPageSchema, DEFAULT_LOGIN_PAGE],
  contact: [contactSchema, DEFAULT_CONTACT],
  registration: [registrationSettingsSchema, DEFAULT_REGISTRATION],
  documents: [documentBrandingSchema, DEFAULT_DOCUMENTS],
  teaching: [teachingSettingsSchema, DEFAULT_TEACHING_SETTINGS],
};

export function readSection(key, stored) {
  const [schema, defaults] = SECTIONS[key];
  const parsed = schema.safeParse(withDefaults(defaults, stored ?? undefined));
  return parsed.success ? parsed.data : withDefaults(defaults, undefined);
}

// API image keys <-> database enum values.
const IMAGE_KINDS = { logo: 'logo', favicon: 'favicon', loginLogo: 'login_logo', loginBackground: 'login_background' };
const KIND_TO_KEY = Object.fromEntries(Object.entries(IMAGE_KINDS).map(([k, v]) => [v, k]));

/**
 * Public path of a branding image, relative to the API base URL. `v` changes
 * whenever the image does, so browsers may cache each URL for good.
 */
export function imagePath(code, kind, updatedAt) {
  return `/public/schools/${encodeURIComponent(code)}/images/${kind}?v=${new Date(updatedAt).getTime().toString(36)}`;
}

/** { logo: path|null, favicon, loginLogo, loginBackground } from SchoolAsset rows ({ kind, updatedAt }). */
export function imagePaths(code, assets) {
  const out = Object.fromEntries(Object.keys(IMAGE_KINDS).map((k) => [k, null]));
  for (const a of assets) out[KIND_TO_KEY[a.kind]] = imagePath(code, a.kind, a.updatedAt);
  return out;
}

function toPublic(school, settings, assets) {
  return {
    name: school.name,
    motto: settings.motto,
    description: settings.description,
    registrationNumber: settings.registrationNumber,
    address: school.address,
    phone: school.phone,
    email: school.email,
    logoUrl: school.logoUrl,
    headName: settings.headName,
    currency: settings.currency,
    appearance: readSection('appearance', settings.appearance),
    loginPage: readSection('loginPage', settings.loginPage),
    contact: readSection('contact', settings.contact),
    registration: readSection('registration', settings.registration),
    documents: readSection('documents', settings.documents),
    /** Academic structure: default teaching model and teaching rules. */
    teaching: readSection('teaching', settings.teaching),
    /** Sections the school runs: only their grades appear in classes, students and staff. */
    phases: settings.phases,
    /** Uploaded images (paths relative to the API base URL). An uploaded logo is shown instead of logoUrl. */
    images: imagePaths(school.code, assets),
    updatedAt: settings.updatedAt > school.updatedAt ? settings.updatedAt : school.updatedAt,
  };
}

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj && obj[k] !== undefined).map((k) => [k, obj[k]]));
const ASSET_SELECT = { kind: true, updatedAt: true };

/**
 * A section can't be dropped while current students are in its classes in the
 * active academic year (move or promote them first).
 */
async function assertPhasesCanBeDropped(db, schoolId, phases) {
  const dropped = SCHOOL_PHASES.filter((p) => !phases.includes(p));
  if (!dropped.length) return;
  const year = await getActiveYear(db, schoolId);
  if (!year) return;
  const inUse = await db.enrollment.groupBy({
    by: ['classId'],
    where: { academicYearId: year.id, student: { archivedAt: null }, class: { archivedAt: null, level: { phase: { in: dropped } } } },
    _count: { _all: true },
  });
  const students = inUse.reduce((n, r) => n + r._count._all, 0);
  if (students) {
    const names = dropped.map((p) => SCHOOL_PHASE_LABELS[p]).join(' / ');
    const message = `${students} student${students === 1 ? ' is' : 's are'} in ${names} classes in ${year.name}. Move them before removing ${names}.`;
    throw conflict('PHASE_IN_USE', message, { fieldErrors: { phases: [message] }, paths: { phases: message } });
  }
}

/**
 * @param {import('@prisma/client').PrismaClient} db school-scoped client (req.db)
 * @param {string} schoolId req.schoolId
 */
export async function getSettings(db, schoolId) {
  const [school, settings, assets] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: schoolId } }),
    // Every school gets a row at registration; create one if it's somehow missing.
    db.schoolSettings.upsert({ where: { schoolId }, update: {}, create: {} }),
    db.schoolAsset.findMany({ select: ASSET_SELECT }),
  ]);
  return toPublic(school, settings, assets);
}

/** @param {object} data already validated with schoolSettingsSchema */
export async function updateSettings(db, schoolId, data) {
  const settingsData = pick(data, SETTINGS_FIELDS);
  if (data.phases) await assertPhasesCanBeDropped(db, schoolId, data.phases);

  // Images: a data URL replaces, null removes, a missing key keeps.
  const imageOps = [];
  for (const [key, value] of Object.entries(data.images ?? {})) {
    if (value === undefined) continue;
    const kind = IMAGE_KINDS[key];
    if (value === null) {
      imageOps.push(db.schoolAsset.deleteMany({ where: { kind } }));
    } else {
      const img = decodeDataUrl(value, `images.${key}`);
      imageOps.push(
        db.schoolAsset.upsert({
          where: { schoolId_kind: { schoolId, kind } },
          update: img,
          create: { kind, ...img },
          select: ASSET_SELECT, // not the image bytes
        }),
      );
    }
  }

  // One round trip: everything succeeds or nothing changes.
  const results = await db.$transaction([
    db.school.update({ where: { id: schoolId }, data: pick(data, SCHOOL_FIELDS) }),
    db.schoolSettings.upsert({ where: { schoolId }, update: settingsData, create: settingsData }),
    ...imageOps,
    db.schoolAsset.findMany({ select: ASSET_SELECT }),
  ]);
  const [school, settings] = results;
  return toPublic(school, settings, results.at(-1));
}
