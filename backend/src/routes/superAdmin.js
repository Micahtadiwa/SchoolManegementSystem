import { Router } from 'express';
import { PLATFORM_ROLES, platformLoginSchema } from '@smc/shared';
import { prisma } from '../db.js';
import { hashPassword, signPlatformToken, toPublicPlatformAdmin, verifyPassword } from '../lib/auth.js';
import { HttpError } from '../lib/errors.js';
import { logPlatform } from '../lib/audit.js';
import { createLoginThrottle } from '../lib/loginThrottle.js';
import { requirePlatformAuth } from '../middleware/platformAuth.js';
import { getSuperAdminOverview } from '../services/superAdmin.js';

/**
 * The super admin's private dashboard API (/api/superadmin), used only by the
 * unlisted /superadmindashboard page.
 *
 * Only active platform admins with role super_admin get anything here. Anyone
 * else, signed in or not, gets exactly the API's normal "no such route" 404,
 * so the endpoints don't reveal that they exist. Sign-in answers a wrong
 * password and a non-super-admin account the same way.
 */
export const superAdminRouter = Router();

/** Byte-for-byte the response of the app's notFoundHandler. */
function routeNotFound(req) {
  return new HttpError(404, 'NOT_FOUND', `No route for ${req.method} ${req.originalUrl.split('?')[0]}`);
}

const invalidCredentials = () => new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');

const throttle = createLoginThrottle({ maxFailures: 5, windowMs: 15 * 60 * 1000 });

let dummyHash;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));

superAdminRouter.post('/auth/login', async (req, res) => {
  const { email, password } = platformLoginSchema.parse(req.body);
  const key = `${req.ip}|${email}`;
  const waitMs = throttle.retryAfterMs(key);
  if (waitMs > 0) {
    res.set('Retry-After', String(Math.ceil(waitMs / 1000)));
    throw new HttpError(429, 'TOO_MANY_ATTEMPTS', `Too many failed sign-in attempts. Try again in ${Math.ceil(waitMs / 60000)} minute(s).`);
  }

  const admin = await prisma.platformAdmin.findUnique({ where: { email } });
  // Always compare a hash so a missing account takes as long as a wrong password.
  const ok = await verifyPassword(password, admin?.passwordHash ?? (await getDummyHash()));
  if (!admin || !ok || !admin.isActive || admin.role !== PLATFORM_ROLES.SUPER_ADMIN) {
    throttle.fail(key);
    throw invalidCredentials();
  }
  throttle.succeed(key);

  const updated = await prisma.platformAdmin.update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } });
  await logPlatform(prisma, {
    adminId: admin.id, action: 'admin.signed_in', entity: 'PlatformAdmin', entityId: admin.id,
    summary: `${admin.email} signed in to the super admin dashboard`,
  });
  res.json({ token: signPlatformToken(updated), admin: toPublicPlatformAdmin(updated) });
});

/** Platform auth + super_admin, with every failure turned into a plain 404. */
async function requireHiddenSuperAdmin(req, res, next) {
  try {
    await requirePlatformAuth(req, res, () => {});
  } catch {
    throw routeNotFound(req);
  }
  if (req.platformAdmin?.role !== PLATFORM_ROLES.SUPER_ADMIN) throw routeNotFound(req);
  next();
}

superAdminRouter.use(requireHiddenSuperAdmin);

superAdminRouter.get('/auth/me', (req, res) => {
  res.json({ admin: toPublicPlatformAdmin(req.platformAdmin) });
});

superAdminRouter.get('/overview', async (_req, res) => {
  res.json(await getSuperAdminOverview());
});

// Anything else under /api/superadmin: the same 404 as an unknown route.
superAdminRouter.use((req) => {
  throw routeNotFound(req);
});
