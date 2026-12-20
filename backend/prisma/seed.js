// Seeds the platform and a demo school. Safe to run more than once: existing
// rows are kept (passwords are never reset); a missing username is filled in.
//
//   1. A platform super admin (SEED_PLATFORM_ADMIN_EMAIL / _PASSWORD).
//   2. The standard per-user plan, only if there are no plans yet.
//   3. The demo school (SEED_SCHOOL_CODE, default "de01"), approved and
//      active, with an admin and (optionally) one demo user per role.
//      A database migrated from the single-school version already has its school
//      (code = first two letters of the old school name + "01"); set SEED_SCHOOL_CODE to it.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_PRICING, ROLES } from '@smc/shared';

const prisma = new PrismaClient();
const rounds = Number(process.env.BCRYPT_ROUNDS ?? 12);

const platformEmail = (process.env.SEED_PLATFORM_ADMIN_EMAIL ?? 'owner@platform.test').toLowerCase();
const platformPassword = process.env.SEED_PLATFORM_ADMIN_PASSWORD ?? 'Owner123!';

const schoolCode = (process.env.SEED_SCHOOL_CODE ?? 'de01').toLowerCase();
const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@school.test').toLowerCase();
const adminUsername = (process.env.SEED_ADMIN_USERNAME ?? 'admin').toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';
const withDemo = (process.env.SEED_DEMO_USERS ?? 'true') !== 'false';
const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'Password123!';

/**
 * Starter plan: schools choose a 1-month free trial or to pay straight away;
 * then $2.00 per user for a user's first month and $0.50 per user per month
 * after that. Parents are free. Edit prices in the platform console; existing
 * invoices keep their price.
 */
const starterPlans = [
  {
    code: 'standard',
    name: 'Standard',
    description: 'Start with a free month, or pay now. Then $2.00 per user for their first month and $0.50 per user per month after. Parents are free.',
    currency: 'USD',
    ...DEFAULT_PRICING,
  },
];

const demoUsers = [
  { username: 'bursar', email: 'bursar@school.test', firstName: 'Bella', lastName: 'Bursar', role: ROLES.BURSAR },
  { username: 'teacher', email: 'teacher@school.test', firstName: 'Tom', lastName: 'Teacher', role: ROLES.TEACHER },
  { username: 'parent', email: 'parent@school.test', firstName: 'Paula', lastName: 'Parent', role: ROLES.PARENT },
  { username: 'student', email: 'student@school.test', firstName: 'Sam', lastName: 'Student', role: ROLES.STUDENT },
];

async function ensurePlatformAdmin() {
  const existing = await prisma.platformAdmin.findUnique({ where: { email: platformEmail } });
  if (existing) {
    console.log(`  exists   platform super admin ${platformEmail}`);
    return;
  }
  await prisma.platformAdmin.create({
    data: {
      email: platformEmail,
      firstName: 'Platform',
      lastName: 'Owner',
      role: 'super_admin',
      passwordHash: await bcrypt.hash(platformPassword, rounds),
    },
  });
  console.log(`  created  platform super admin ${platformEmail} password: ${platformPassword}`);
}

async function ensurePlans() {
  if ((await prisma.subscriptionPlan.count()) > 0) {
    console.log('  plans already exist, left unchanged');
    return;
  }
  for (const plan of starterPlans) {
    await prisma.subscriptionPlan.create({ data: plan });
    console.log(`  created  plan ${plan.code}`);
  }
}

async function ensureSchool() {
  const existing = await prisma.school.findUnique({ where: { code: schoolCode } });
  if (existing) {
    console.log(`  exists   school ${schoolCode} (${existing.status}, ${existing.approvalStatus})`);
    return existing;
  }
  const school = await prisma.school.create({
    data: {
      code: schoolCode,
      name: 'Demo School',
      type: 'private',
      status: 'active',
      approvalStatus: 'approved',
      approvedAt: new Date(),
      settings: { create: { motto: 'Learning for life', currency: 'USD' } },
    },
  });
  console.log(`  created  school ${schoolCode} (active, approved)`);
  return school;
}

async function ensureUser(schoolId, { username, email, firstName, lastName, role }, password) {
  const existing = await prisma.user.findUnique({ where: { schoolId_email: { schoolId, email } } });
  if (existing) {
    if (!existing.username) {
      await prisma.user.update({ where: { id: existing.id }, data: { username } });
      console.log(`  updated  ${role.padEnd(8)} ${username.padEnd(8)} (username added)`);
    } else {
      console.log(`  exists   ${role.padEnd(8)} ${existing.username}`);
    }
    return;
  }
  await prisma.user.create({
    data: { schoolId, username, email, firstName, lastName, role, passwordHash: await bcrypt.hash(password, rounds) },
  });
  console.log(`  created  ${role.padEnd(8)} ${username.padEnd(8)} password: ${password}`);
}

async function main() {
  console.log('Platform:');
  await ensurePlatformAdmin();
  await ensurePlans();

  console.log('School:');
  const school = await ensureSchool();
  await prisma.schoolSettings.upsert({ where: { schoolId: school.id }, update: {}, create: { schoolId: school.id } });

  console.log(`Users (sign in with school code "${school.code}"):`);
  await ensureUser(
    school.id,
    { username: adminUsername, email: adminEmail, firstName: 'School', lastName: 'Admin', role: ROLES.ADMIN },
    adminPassword,
  );
  if (withDemo) {
    for (const u of demoUsers) await ensureUser(school.id, u, demoPassword);
  }

  if (process.env.NODE_ENV === 'production' && withDemo) {
    console.warn('\nWARNING: demo users were seeded in production. Set SEED_DEMO_USERS=false.');
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
