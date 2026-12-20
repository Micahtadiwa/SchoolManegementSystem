// Public (signed-out) school branding: what the sign-in page shows once a
// school code is typed, and the branding images themselves.
//
// There is no signed-in school here, so these read with the unscoped client,
// always filtered by the school's code. They return only what a sign-in page
// shows anyway (name, motto, logo, colours, welcome text), never contacts or
// settings, and nothing for a rejected registration.
import { schoolCodeSchema } from '@smc/shared';
import { prisma } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { imagePaths, readSection } from './settings.js';

const notFound = () => new HttpError(404, 'NOT_FOUND', 'No school with that code');
const visible = { approvalStatus: { not: 'rejected' } };

function parseCode(raw) {
  const parsed = schoolCodeSchema.safeParse(raw);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

export async function getPublicBranding(rawCode) {
  const code = parseCode(rawCode);
  const school = await prisma.school.findFirst({
    where: { code, ...visible },
    select: {
      code: true,
      name: true,
      logoUrl: true,
      settings: { select: { motto: true, description: true, appearance: true, loginPage: true } },
      assets: { select: { kind: true, updatedAt: true } },
    },
  });
  if (!school) throw notFound();

  const images = imagePaths(school.code, school.assets);
  return {
    code: school.code,
    name: school.name,
    motto: school.settings?.motto ?? null,
    description: school.settings?.description ?? null,
    /** Uploaded logo path, else the logo link. */
    logo: images.logo ?? school.logoUrl,
    images,
    appearance: readSection('appearance', school.settings?.appearance),
    loginPage: readSection('loginPage', school.settings?.loginPage),
  };
}

const KINDS = new Set(['logo', 'favicon', 'login_logo', 'login_background']);

/** @returns {Promise<{ mimeType: string, data: Buffer, updatedAt: Date }>} */
export async function getPublicImage(rawCode, kind) {
  const code = parseCode(rawCode);
  if (!KINDS.has(kind)) throw notFound();
  const asset = await prisma.schoolAsset.findFirst({
    where: { kind, school: { code, ...visible } },
    select: { mimeType: true, data: true, updatedAt: true },
  });
  if (!asset) throw new HttpError(404, 'NOT_FOUND', 'No such image');
  return asset;
}
