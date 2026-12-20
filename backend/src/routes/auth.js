import { Router } from 'express';
import { ACCOUNT_MANAGER_ROLES, changePasswordSchema, loginSchema } from '@smc/shared';
import { prisma } from '../db.js';
import { hashPassword, signToken, toPublicUser, verifyPassword } from '../lib/auth.js';
import { HttpError, badRequest } from '../lib/errors.js';
import { SCHOOL_ACCESS_INCLUDE, schoolAccess } from '../lib/schoolAccess.js';
import { requireSchoolAccount } from '../middleware/auth.js';
import { createLoginThrottle } from '../lib/loginThrottle.js';

export const authRouter = Router();

// Compared against when the school or user is unknown, so response time doesn't reveal which accounts exist.
let dummyHash;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));

const invalidCredentials = () => new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');

// Password guessing: 10 failures per IP + school + sign-in name, and 50 per IP
// (any account), in 15 minutes. A successful sign-in clears the account's count.
const accountThrottle = createLoginThrottle({ maxFailures: 10, windowMs: 15 * 60 * 1000 });
const ipThrottle = createLoginThrottle({ maxFailures: 50, windowMs: 15 * 60 * 1000 });
const LOGIN_THROTTLE_ON = process.env.LOGIN_THROTTLE !== 'off';

function refuseIfThrottled(res, keys) {
  if (!LOGIN_THROTTLE_ON) return;
  const waitMs = Math.max(accountThrottle.retryAfterMs(keys.account), ipThrottle.retryAfterMs(keys.ip));
  if (waitMs > 0) {
    res.set('Retry-After', String(Math.ceil(waitMs / 1000)));
    throw new HttpError(429, 'TOO_MANY_ATTEMPTS', `Too many failed sign-in attempts. Try again in ${Math.ceil(waitMs / 60000)} minute(s).`);
  }
}
function failed(keys) {
  accountThrottle.fail(keys.account);
  ipThrottle.fail(keys.ip);
}

/**
 * School user sign-in: { schoolCode, username, password } (username = email,
 * or a username for accounts that have one). Checks, in order: the school code
 * exists (it is public, so saying so reveals nothing), the user belongs to THAT
 * school, the password, then whether the account is active (only said once the
 * password is right, so it never reveals which emails have accounts).
 * Users of a school that can't be used right now (pending, suspended, expired)
 * get 403 with the reason — except the school's admins, who may sign in to see
 * the status and submit payment (school routes still refuse them).
 */
authRouter.post('/login', async (req, res) => {
  const { schoolCode, username, password } = loginSchema.parse(req.body);
  const keys = { account: `${req.ip}|${schoolCode}|${username}`, ip: req.ip };
  refuseIfThrottled(res, keys);

  // One query: the user of THIS school (by username or email) with their school.
  // (username/email are unique per school, so at most one row matches.)
  const user = await prisma.user.findFirst({
    relationLoadStrategy: 'join',
    where: {
      school: { code: schoolCode },
      ...(username.includes('@') ? { email: username } : { username }),
    },
    include: { school: { include: SCHOOL_ACCESS_INCLUDE }, guardian: { select: { id: true } } },
  });
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok) {
    failed(keys);
    if (!user && !(await prisma.school.findUnique({ where: { code: schoolCode }, select: { id: true } }))) {
      throw new HttpError(401, 'INVALID_SCHOOL_CODE', 'That school code was not found. Check the code your school gave you.');
    }
    throw invalidCredentials();
  }
  accountThrottle.succeed(keys.account);
  if (!user.isActive) {
    throw new HttpError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated. Contact your school administrator.');
  }

  const { school } = user;
  const access = schoolAccess(school);
  // Administrators and principals may still sign in to see the status and pay.
  if (!access.allowed && !ACCOUNT_MANAGER_ROLES.includes(user.role)) throw new HttpError(403, access.code, access.message);

  // lastLoginAt is informational: record it without making the user wait for it.
  const lastLoginAt = new Date();
  prisma.user.update({ where: { id: user.id }, data: { lastLoginAt } }).catch(() => {});
  const signedIn = { ...user, lastLoginAt };
  res.json({ token: signToken(signedIn), user: toPublicUser(signedIn, school) });
});

authRouter.get('/me', requireSchoolAccount, (req, res) => {
  res.json({ user: toPublicUser(req.user, req.school) });
});

authRouter.post('/change-password', requireSchoolAccount, async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

  const ok = await verifyPassword(currentPassword, req.user.passwordHash);
  // 400, not 401: the session is still valid, and clients treat 401 as "signed out".
  if (!ok) {
    throw badRequest('Current password is incorrect', {
      formErrors: [],
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }

  if (currentPassword === newPassword) {
    throw badRequest('Choose a password different from the current one', {
      formErrors: [],
      fieldErrors: { newPassword: ['Choose a password different from the current one'] },
    });
  }

  const passwordHash = await hashPassword(newPassword);
  const [updated] = await prisma.$transaction([
    prisma.user.update({
      where: { id: req.user.id },
      data: { passwordHash, tokenVersion: { increment: 1 }, mustChangePassword: false },
    }),
    // An admin's reset that was waiting for this user is now done (Password Reset Management history).
    prisma.passwordReset.updateMany({
      where: { schoolId: req.user.schoolId, userId: req.user.id, completedAt: null, supersededAt: null },
      data: { completedAt: new Date() },
    }),
  ]);

  // Old tokens are now invalid; give the caller a fresh one.
  res.json({ token: signToken(updated) });
});
