import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { HttpError } from './errors.js';

/**
 * Models owned by a school: every model with a `schoolId` column, except the
 * platform's own audit log (its schoolId is only a reference).
 * Global models (ClassLevel, SubscriptionPlan, PlatformAdmin, School ...) are not scoped.
 */
export const TENANT_MODELS = Object.freeze(
  new Set(
    Prisma.dmmf.datamodel.models
      .filter((m) => m.name !== 'PlatformAuditLog' && m.fields.some((f) => f.name === 'schoolId'))
      .map((m) => m.name),
  ),
);

const WHERE_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany',
  'count', 'aggregate', 'groupBy',
  'update', 'updateMany', 'updateManyAndReturn',
  'delete', 'deleteMany',
  'upsert',
]);
const CREATE_OPS = new Set(['create', 'createMany', 'createManyAndReturn']);

function crossTenant() {
  // A bug in our own code, never user input: fail loudly.
  return new HttpError(500, 'TENANT_VIOLATION', 'Something went wrong on the server');
}

/** Sets schoolId on data; refuses data that names a different school. */
function stampSchool(data, schoolId) {
  if (!data || typeof data !== 'object') return data;
  if ('schoolId' in data && data.schoolId !== schoolId) throw crossTenant();
  return { ...data, schoolId };
}

/** Data for an update may not move the row to another school. */
function guardUpdate(data, schoolId) {
  if (data && typeof data === 'object' && 'schoolId' in data && data.schoolId !== schoolId) throw crossTenant();
  return data;
}

/**
 * A Prisma client limited to ONE school. Every query on a school-owned model
 * gets `schoolId` added to its `where`, and every create gets `schoolId` set,
 * so a request can only read or change its own school's rows. Use it for all
 * school routes: `req.db` (set by requireAuth) is one of these.
 *
 * Notes:
 * - Relations between school rows are compound foreign keys that include
 *   schoolId, so `include`d / nested rows are always from the same school too.
 * - Raw SQL ($queryRaw / $executeRaw) is NOT scoped. Don't use it in school routes.
 * - The schoolId must come from the authenticated user's database row, never
 *   from the request body, query or URL.
 */
export function forSchool(schoolId) {
  if (typeof schoolId !== 'string' || !schoolId) throw new Error('forSchool: schoolId is required');

  return prisma.$extends({
    name: `tenant:${schoolId}`,
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);

          const next = { ...args };
          if (WHERE_OPS.has(operation)) {
            next.where = { ...(args.where ?? {}), schoolId };
          }
          if (CREATE_OPS.has(operation)) {
            next.data = Array.isArray(args.data)
              ? args.data.map((d) => stampSchool(d, schoolId))
              : stampSchool(args.data, schoolId);
          }
          if (operation === 'upsert') {
            next.create = stampSchool(args.create, schoolId);
            next.update = guardUpdate(args.update, schoolId);
          }
          if (operation === 'update' || operation === 'updateMany' || operation === 'updateManyAndReturn') {
            next.data = guardUpdate(args.data, schoolId);
          }
          return query(next);
        },
      },
    },
  });
}
