import { isPlatformRole } from '@smc/shared';
import { prisma } from '../db.js';
import { AUDIENCE, verifyToken } from '../lib/auth.js';
import { forbidden, unauthorized } from '../lib/errors.js';

/**
 * Platform routes: requires a platform administrator's token (audience
 * "platform"). School tokens — including a school admin's — are refused with
 * 403. Sets req.platformAdmin. Platform admins have no school and no req.db:
 * platform services use the unscoped client on purpose.
 */
export async function requirePlatformAuth(req, _res, next) {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) throw unauthorized();

  const payload = verifyToken(token, AUDIENCE.PLATFORM);
  if (!payload?.sub) {
    if (verifyToken(token, AUDIENCE.SCHOOL)) {
      throw forbidden('This needs a platform administrator account. School accounts cannot use it.');
    }
    throw unauthorized('Your session is invalid or has expired. Please sign in again.');
  }

  const admin = await prisma.platformAdmin.findUnique({ where: { id: payload.sub } });
  if (!admin || !admin.isActive || admin.tokenVersion !== payload.tv) {
    throw unauthorized('Your session is invalid or has expired. Please sign in again.');
  }
  req.platformAdmin = admin;
  next();
}

/** Use after requirePlatformAuth. */
export function requirePlatformRole(...roles) {
  const allowed = roles.flat();
  for (const r of allowed) {
    if (!isPlatformRole(r)) throw new Error(`requirePlatformRole: unknown role "${r}"`);
  }
  return (req, _res, next) => {
    if (!req.platformAdmin) throw unauthorized();
    if (!allowed.includes(req.platformAdmin.role)) throw forbidden();
    next();
  };
}
