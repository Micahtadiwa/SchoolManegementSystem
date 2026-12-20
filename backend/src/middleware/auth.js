import { BASE_ROLES, ROLE_LABELS, baseRole, roleAllowsModule } from '@smc/shared';
import { prisma } from '../db.js';
import { AUDIENCE, verifyToken } from '../lib/auth.js';
import { HttpError, forbidden, unauthorized } from '../lib/errors.js';
import { SCHOOL_ACCESS_INCLUDE, schoolAccess } from '../lib/schoolAccess.js';
import { forSchool } from '../lib/tenant.js';

const SESSION_ENDED = 'Your session is invalid or has expired. Please sign in again.';

/** API areas -> module keys (MODULES), for the staff positions' module limits (ROLE_ACCESS). */
const API_MODULES = {
  '/api/students': 'students',
  '/api/staff': 'staff',
  '/api/guardians': 'guardians',
  '/api/academics': 'classes',
  '/api/subjects': 'classes',
  '/api/attendance': 'attendance',
  '/api/exams': 'exams',
  '/api/results': 'results',
  '/api/report-cards': 'report-cards',
  '/api/timetable': 'timetable',
  '/api/fees': 'fees',
  '/api/notices': 'notices',
  '/api/settings': 'settings',
  '/api/school-account': 'subscription',
  '/api/user-accounts': 'user-accounts',
  '/api/password-resets': 'password-resets',
};
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuses a module the account's position doesn't allow (403). Exempt: reading
 * settings (every user's branding) and the "own records" reads (/me,
 * /published) a staff member who is also a parent uses for their children.
 */
function assertModuleAllowed(req) {
  const { accountRole } = req.user;
  const moduleKey = API_MODULES[req.baseUrl];
  if (!moduleKey) return;
  const read = READS.has(req.method);
  if (read && (moduleKey === 'settings' || /^\/(me|published)(\/|$)/.test(req.path))) return;
  if (!roleAllowsModule(accountRole, moduleKey, { write: !read })) {
    throw forbidden(read ? `A ${ROLE_LABELS[accountRole]} account can't open this part of the system.` : `A ${ROLE_LABELS[accountRole]} account can view this but not change it.`);
  }
}

function bearerToken(req) {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) throw unauthorized();
  return token;
}

/**
 * Loads the signed-in school user and their school, and sets:
 *   req.user     the User row (current role, from the database)
 *   req.school   the School row
 *   req.schoolId the user's school id — the ONLY school id school routes may use
 *   req.db       a Prisma client scoped to that school (see lib/tenant.js)
 * The school id is taken from the user's database row and must match the
 * token's `sid`; nothing the client sends can change it.
 */
async function loadSchoolSession(req) {
  const token = bearerToken(req);
  const payload = verifyToken(token, AUDIENCE.SCHOOL);
  if (!payload?.sub || !payload.sid) {
    // A valid platform token is not a "signed out" case: say it's the wrong kind of account.
    if (verifyToken(token, AUDIENCE.PLATFORM)) throw forbidden('Platform administrators cannot use school routes.');
    throw unauthorized(SESSION_ENDED);
  }

  // Load on every request so deactivation, role changes, password changes and
  // school suspension take effect immediately. This runs on EVERY request, so it
  // is one SQL query (join) rather than one query per relation.
  const user = await prisma.user.findUnique({
    relationLoadStrategy: 'join',
    where: { id: payload.sub },
    include: { school: { include: SCHOOL_ACCESS_INCLUDE }, guardian: { select: { id: true } } },
  });
  if (!user || !user.isActive || user.tokenVersion !== payload.tv || user.schoolId !== payload.sid) {
    throw unauthorized(SESSION_ENDED);
  }

  const { school, ...userRow } = user;
  // Permission checks use the base role (principal -> admin, hod -> teacher…);
  // accountRole is the account's own role, for module limits and display.
  req.user = { ...userRow, accountRole: userRow.role, role: baseRole(userRow.role) };
  req.school = school;
  req.schoolId = school.id;
  req.db = forSchool(school.id);
  assertModuleAllowed(req);
}

/**
 * School routes: requires a signed-in school user whose school may use the
 * system (approved, active, subscription current). Otherwise 403 with a
 * SCHOOL_* / SUBSCRIPTION_EXPIRED code — not 401, the session is still valid.
 */
export async function requireAuth(req, _res, next) {
  await loadSchoolSession(req);
  const access = schoolAccess(req.school);
  if (!access.allowed) throw new HttpError(403, access.code, access.message);
  // A temporary password from an admin opens only the account routes (change password) until replaced.
  if (req.user.mustChangePassword) {
    throw new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'Choose a new password before using the school system.');
  }
  next();
}

/**
 * Like requireAuth but lets users of a pending / suspended / expired school
 * through. Only for account routes (who am I, change password, registration
 * status and subscription payment).
 */
export async function requireSchoolAccount(req, _res, next) {
  await loadSchoolSession(req);
  next();
}

/**
 * Use after requireAuth / requireSchoolAccount. Allows only the listed BASE
 * roles (admin, bursar, teacher, parent, student): req.user.role is the base
 * role, so a principal passes as admin and a head of department as teacher.
 */
export function requireRole(...roles) {
  const allowed = roles.flat();
  for (const r of allowed) {
    if (!BASE_ROLES.includes(r)) throw new Error(`requireRole: unknown role "${r}" (use base roles)`);
  }
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!allowed.includes(req.user.role)) throw forbidden();
    next();
  };
}
