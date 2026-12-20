import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { baseRole } from '@smc/shared';
import { schoolAccess } from './schoolAccess.js';

/**
 * Two kinds of token, told apart by the JWT audience:
 *   "school"   - a school user. Carries `sid` (their school's id).
 *   "platform" - a platform administrator. Has no school.
 * Each middleware only accepts its own audience, so a school admin's token can
 * never open a platform route, and the other way round.
 */
export const AUDIENCE = Object.freeze({ SCHOOL: 'school', PLATFORM: 'platform' });

export function hashPassword(password) {
  return bcrypt.hash(password, config.bcryptRounds);
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/** Token for a school user. The school id comes from the database row, never from the client. */
export function signToken(user) {
  return jwt.sign({ sid: user.schoolId, role: user.role, tv: user.tokenVersion }, config.jwtSecret, {
    subject: user.id,
    audience: AUDIENCE.SCHOOL,
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

/** Token for a platform administrator. */
export function signPlatformToken(admin) {
  return jwt.sign({ role: admin.role, tv: admin.tokenVersion }, config.jwtSecret, {
    subject: admin.id,
    audience: AUDIENCE.PLATFORM,
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

/** Returns the decoded payload, or null when the token is invalid, expired or for another audience. */
export function verifyToken(token, audience) {
  if (!audience) throw new Error('verifyToken: audience is required');
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], audience });
  } catch {
    return null;
  }
}

/** The school summary sent to clients with the user. */
export function toPublicSchool(school) {
  if (!school) return null;
  return {
    id: school.id,
    code: school.code,
    name: school.name,
    type: school.type,
    logoUrl: school.logoUrl,
    status: school.status,
    approvalStatus: school.approvalStatus,
    access: schoolAccess(school),
  };
}

/** The user shape returned by the API. Never includes the password hash. */
export function toPublicUser(user, school = user.school) {
  return {
    id: user.id,
    schoolId: user.schoolId,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    /** The base role every permission check uses (principal -> admin, hod -> teacher…). */
    role: baseRole(user.accountRole ?? user.role),
    /** The account's own role (principal, clerk…): module limits and display. */
    accountRole: user.accountRole ?? user.role,
    isActive: user.isActive,
    /** True after an admin set a temporary password: the user must choose their own first. */
    mustChangePassword: Boolean(user.mustChangePassword),
    /** Linked to a parent / guardian record: sees "My Children" (whatever the role). */
    isGuardian: Boolean(user.guardian),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    ...(school ? { school: toPublicSchool(school) } : {}),
  };
}

export function toPublicPlatformAdmin(admin) {
  return {
    id: admin.id,
    email: admin.email,
    firstName: admin.firstName,
    lastName: admin.lastName,
    role: admin.role,
    isActive: admin.isActive,
    lastLoginAt: admin.lastLoginAt,
    createdAt: admin.createdAt,
  };
}
