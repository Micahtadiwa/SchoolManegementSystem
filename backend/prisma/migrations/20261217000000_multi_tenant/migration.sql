-- ===========================================================================
-- Multi-tenant redesign: one platform, many schools.
--
-- * Adds the platform layer (PlatformAdmin, SubscriptionPlan, PlatformAuditLog),
--   the School tenant table and the school's platform subscription + payments.
-- * Adds "schoolId" to every school-owned table and replaces single-column
--   foreign keys with compound (schoolId, id) keys, so rows of different schools
--   can never be linked.
-- * Makes codes/numbers unique per school instead of globally.
--
-- EXISTING DATA IS KEPT. If the database already holds single-school data, a
-- school with id 'legacy_school' is created from the old SchoolSettings row
-- (name, address, phone, email, logo), marked approved + active, and every
-- existing row is assigned to it. Its sign-in code is the first two letters
-- of the school name + "01" (e.g. "Demo School" -> "de01"); its type is private.
-- No rows are deleted. The only columns dropped are SchoolSettings' name,
-- address, phone, email and logoUrl, AFTER they are copied onto School.
-- ===========================================================================

-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('super_admin', 'admin');

-- CreateEnum
CREATE TYPE "SchoolType" AS ENUM ('public', 'private', 'mission');

-- CreateEnum
CREATE TYPE "SchoolStatus" AS ENUM ('pending', 'active', 'suspended', 'inactive');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('pending_payment', 'active', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "PaymentVerificationStatus" AS ENUM ('pending', 'verified', 'rejected');

-- DropForeignKey
ALTER TABLE "ActivityLog" DROP CONSTRAINT "ActivityLog_actorId_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT "AttendanceRecord_classId_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT "AttendanceRecord_recordedById_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT "AttendanceRecord_studentId_fkey";

-- DropForeignKey
ALTER TABLE "ClassSubject" DROP CONSTRAINT "ClassSubject_classId_fkey";

-- DropForeignKey
ALTER TABLE "ClassSubject" DROP CONSTRAINT "ClassSubject_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "ClassSubject" DROP CONSTRAINT "ClassSubject_teacherId_fkey";

-- DropForeignKey
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_academicYearId_fkey";

-- DropForeignKey
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_classId_fkey";

-- DropForeignKey
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Exam" DROP CONSTRAINT "Exam_termId_fkey";

-- DropForeignKey
ALTER TABLE "ExamPaper" DROP CONSTRAINT "ExamPaper_classId_fkey";

-- DropForeignKey
ALTER TABLE "ExamPaper" DROP CONSTRAINT "ExamPaper_examId_fkey";

-- DropForeignKey
ALTER TABLE "ExamPaper" DROP CONSTRAINT "ExamPaper_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_feeItemId_fkey";

-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_termId_fkey";

-- DropForeignKey
ALTER TABLE "Guardian" DROP CONSTRAINT "Guardian_userId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_createdById_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_termId_fkey";

-- DropForeignKey
ALTER TABLE "InvoiceItem" DROP CONSTRAINT "InvoiceItem_feeItemId_fkey";

-- DropForeignKey
ALTER TABLE "InvoiceItem" DROP CONSTRAINT "InvoiceItem_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Mark" DROP CONSTRAINT "Mark_enteredById_fkey";

-- DropForeignKey
ALTER TABLE "Mark" DROP CONSTRAINT "Mark_paperId_fkey";

-- DropForeignKey
ALTER TABLE "Mark" DROP CONSTRAINT "Mark_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Notice" DROP CONSTRAINT "Notice_authorId_fkey";

-- DropForeignKey
ALTER TABLE "Notice" DROP CONSTRAINT "Notice_classId_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_userId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_receivedById_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_studentId_fkey";

-- DropForeignKey
ALTER TABLE "ReportCard" DROP CONSTRAINT "ReportCard_classId_fkey";

-- DropForeignKey
ALTER TABLE "ReportCard" DROP CONSTRAINT "ReportCard_studentId_fkey";

-- DropForeignKey
ALTER TABLE "ReportCard" DROP CONSTRAINT "ReportCard_termId_fkey";

-- DropForeignKey
ALTER TABLE "SchoolClass" DROP CONSTRAINT "SchoolClass_academicYearId_fkey";

-- DropForeignKey
ALTER TABLE "SchoolClass" DROP CONSTRAINT "SchoolClass_classTeacherId_fkey";

-- DropForeignKey
ALTER TABLE "Staff" DROP CONSTRAINT "Staff_userId_fkey";

-- DropForeignKey
ALTER TABLE "Student" DROP CONSTRAINT "Student_userId_fkey";

-- DropForeignKey
ALTER TABLE "StudentGuardian" DROP CONSTRAINT "StudentGuardian_guardianId_fkey";

-- DropForeignKey
ALTER TABLE "StudentGuardian" DROP CONSTRAINT "StudentGuardian_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Term" DROP CONSTRAINT "Term_academicYearId_fkey";

-- DropForeignKey
ALTER TABLE "TimetableEntry" DROP CONSTRAINT "TimetableEntry_classId_fkey";

-- DropForeignKey
ALTER TABLE "TimetableEntry" DROP CONSTRAINT "TimetableEntry_periodId_fkey";

-- DropForeignKey
ALTER TABLE "TimetableEntry" DROP CONSTRAINT "TimetableEntry_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "TimetableEntry" DROP CONSTRAINT "TimetableEntry_teacherId_fkey";

-- DropIndex
DROP INDEX "AcademicYear_isCurrent_idx";

-- DropIndex
DROP INDEX "AcademicYear_name_key";

-- DropIndex
DROP INDEX "ActivityLog_createdAt_idx";

-- DropIndex
DROP INDEX "ActivityLog_entity_entityId_idx";

-- DropIndex
DROP INDEX "AttendanceRecord_classId_date_idx";

-- DropIndex
DROP INDEX "AttendanceRecord_date_status_idx";

-- DropIndex
DROP INDEX "ClassSubject_subjectId_idx";

-- DropIndex
DROP INDEX "ClassSubject_teacherId_idx";

-- DropIndex
DROP INDEX "Enrollment_academicYearId_idx";

-- DropIndex
DROP INDEX "Enrollment_classId_idx";

-- DropIndex
DROP INDEX "Exam_startDate_idx";

-- DropIndex
DROP INDEX "ExamPaper_classId_idx";

-- DropIndex
DROP INDEX "ExamPaper_date_idx";

-- DropIndex
DROP INDEX "ExamPaper_subjectId_idx";

-- DropIndex
DROP INDEX "FeeItem_name_key";

-- DropIndex
DROP INDEX "FeeStructure_feeItemId_idx";

-- DropIndex
DROP INDEX "GradeBand_phase_grade_key";

-- DropIndex
DROP INDEX "GradeBand_phase_minScore_idx";

-- DropIndex
DROP INDEX "Guardian_lastName_firstName_idx";

-- DropIndex
DROP INDEX "Guardian_phone_idx";

-- DropIndex
DROP INDEX "Guardian_userId_key";

-- DropIndex
DROP INDEX "Invoice_invoiceNumber_key";

-- DropIndex
DROP INDEX "Invoice_issueDate_idx";

-- DropIndex
DROP INDEX "Invoice_studentId_idx";

-- DropIndex
DROP INDEX "Invoice_termId_status_idx";

-- DropIndex
DROP INDEX "InvoiceItem_feeItemId_idx";

-- DropIndex
DROP INDEX "InvoiceItem_invoiceId_idx";

-- DropIndex
DROP INDEX "Mark_studentId_idx";

-- DropIndex
DROP INDEX "Notice_classId_idx";

-- DropIndex
DROP INDEX "Notice_isPinned_idx";

-- DropIndex
DROP INDEX "Notice_publishedAt_idx";

-- DropIndex
DROP INDEX "Notification_createdAt_idx";

-- DropIndex
DROP INDEX "Payment_invoiceId_idx";

-- DropIndex
DROP INDEX "Payment_method_idx";

-- DropIndex
DROP INDEX "Payment_paidAt_idx";

-- DropIndex
DROP INDEX "Payment_receiptNumber_key";

-- DropIndex
DROP INDEX "Payment_studentId_idx";

-- DropIndex
DROP INDEX "Period_name_key";

-- DropIndex
DROP INDEX "Period_sortOrder_key";

-- DropIndex
DROP INDEX "ReportCard_termId_classId_idx";

-- DropIndex
DROP INDEX "SchoolClass_classTeacherId_idx";

-- DropIndex
DROP INDEX "SchoolClass_levelId_idx";

-- DropIndex
DROP INDEX "Staff_lastName_firstName_idx";

-- DropIndex
DROP INDEX "Staff_nationalId_key";

-- DropIndex
DROP INDEX "Staff_staffNumber_key";

-- DropIndex
DROP INDEX "Staff_staffType_idx";

-- DropIndex
DROP INDEX "Staff_status_idx";

-- DropIndex
DROP INDEX "Staff_userId_key";

-- DropIndex
DROP INDEX "Student_admissionNumber_key";

-- DropIndex
DROP INDEX "Student_lastName_firstName_idx";

-- DropIndex
DROP INDEX "Student_status_idx";

-- DropIndex
DROP INDEX "Student_userId_key";

-- DropIndex
DROP INDEX "StudentGuardian_guardianId_idx";

-- DropIndex
DROP INDEX "Subject_code_key";

-- DropIndex
DROP INDEX "Subject_name_key";

-- DropIndex
DROP INDEX "Subject_phase_idx";

-- DropIndex
DROP INDEX "Term_isCurrent_idx";

-- DropIndex
DROP INDEX "TimetableEntry_subjectId_idx";

-- DropIndex
DROP INDEX "User_email_key";

-- DropIndex
DROP INDEX "User_role_idx";

-- DropIndex
DROP INDEX "User_username_key";


-- ---------------------------------------------------------------------------
-- New platform and tenant tables
-- ---------------------------------------------------------------------------
-- CreateTable
CREATE TABLE "PlatformAdmin" (
    "id" TEXT NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" VARCHAR(100) NOT NULL,
    "lastName" VARCHAR(100) NOT NULL,
    "role" "PlatformRole" NOT NULL DEFAULT 'admin',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPlan" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500),
    "priceCents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "durationMonths" INTEGER NOT NULL,
    "registrationFeeCents" INTEGER NOT NULL DEFAULT 0,
    "maxStudents" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAuditLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT,
    "schoolId" TEXT,
    "action" VARCHAR(50) NOT NULL,
    "entity" VARCHAR(50) NOT NULL,
    "entityId" VARCHAR(30),
    "summary" VARCHAR(255) NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "School" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "type" "SchoolType" NOT NULL,
    "address" VARCHAR(500),
    "phone" VARCHAR(50),
    "email" VARCHAR(254),
    "logoUrl" VARCHAR(2000),
    "status" "SchoolStatus" NOT NULL DEFAULT 'pending',
    "approvalStatus" "ApprovalStatus" NOT NULL DEFAULT 'pending',
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" VARCHAR(500),
    "reviewedById" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "suspensionReason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "School_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolSubscription" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'pending_payment',
    "amountCents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "previousSubscriptionId" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "activatedAt" TIMESTAMP(3),
    "activatedById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPayment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "paidAt" DATE NOT NULL,
    "proofUrl" VARCHAR(2000),
    "note" VARCHAR(500),
    "status" "PaymentVerificationStatus" NOT NULL DEFAULT 'pending',
    "submittedById" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
);
-- ---------------------------------------------------------------------------
-- Existing single-school data -> the legacy school
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_has_data boolean;
  v_name     text;
  v_address  text;
  v_phone    text;
  v_email    text;
  v_logo     text;
  v_code     text;
BEGIN
  SELECT EXISTS (SELECT 1 FROM "SchoolSettings")
      OR EXISTS (SELECT 1 FROM "User")
      OR EXISTS (SELECT 1 FROM "AcademicYear")
      OR EXISTS (SELECT 1 FROM "Term")
      OR EXISTS (SELECT 1 FROM "SchoolClass")
      OR EXISTS (SELECT 1 FROM "Subject")
      OR EXISTS (SELECT 1 FROM "ClassSubject")
      OR EXISTS (SELECT 1 FROM "Staff")
      OR EXISTS (SELECT 1 FROM "Student")
      OR EXISTS (SELECT 1 FROM "Guardian")
      OR EXISTS (SELECT 1 FROM "StudentGuardian")
      OR EXISTS (SELECT 1 FROM "Enrollment")
      OR EXISTS (SELECT 1 FROM "AttendanceRecord")
      OR EXISTS (SELECT 1 FROM "Exam")
      OR EXISTS (SELECT 1 FROM "ExamPaper")
      OR EXISTS (SELECT 1 FROM "Mark")
      OR EXISTS (SELECT 1 FROM "GradeBand")
      OR EXISTS (SELECT 1 FROM "ReportCard")
      OR EXISTS (SELECT 1 FROM "Period")
      OR EXISTS (SELECT 1 FROM "TimetableEntry")
      OR EXISTS (SELECT 1 FROM "FeeItem")
      OR EXISTS (SELECT 1 FROM "FeeStructure")
      OR EXISTS (SELECT 1 FROM "Invoice")
      OR EXISTS (SELECT 1 FROM "InvoiceItem")
      OR EXISTS (SELECT 1 FROM "Payment")
      OR EXISTS (SELECT 1 FROM "Notice")
      OR EXISTS (SELECT 1 FROM "Notification")
      OR EXISTS (SELECT 1 FROM "ActivityLog")
    INTO v_has_data;

  IF v_has_data THEN
    SELECT "name", "address", "phone", "email", "logoUrl"
      INTO v_name, v_address, v_phone, v_email, v_logo
      FROM "SchoolSettings" WHERE "id" = 1;

    -- School code: first two letters of the name + "01" (e.g. "My School" -> "my01"),
    -- the same format the API uses for new schools (schoolCodePrefix in @smc/shared).
    v_code := left(lower(regexp_replace(coalesce(v_name, ''), '[^a-zA-Z]+', '', 'g')) || 'xx', 2) || '01';

    INSERT INTO "School" ("id", "code", "name", "type", "address", "phone", "email", "logoUrl",
                          "status", "approvalStatus", "approvedAt", "updatedAt")
    VALUES ('legacy_school', v_code, coalesce(v_name, 'My School'), 'private', v_address, v_phone, v_email, v_logo,
            'active', 'approved', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  END IF;
END $$;

-- Add "schoolId" as nullable, fill it, then make it required.
ALTER TABLE "User" ADD COLUMN "schoolId" TEXT;
UPDATE "User" SET "schoolId" = 'legacy_school';
ALTER TABLE "User" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "AcademicYear" ADD COLUMN "schoolId" TEXT;
UPDATE "AcademicYear" SET "schoolId" = 'legacy_school';
ALTER TABLE "AcademicYear" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Term" ADD COLUMN "schoolId" TEXT;
UPDATE "Term" SET "schoolId" = 'legacy_school';
ALTER TABLE "Term" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "SchoolClass" ADD COLUMN "schoolId" TEXT;
UPDATE "SchoolClass" SET "schoolId" = 'legacy_school';
ALTER TABLE "SchoolClass" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Subject" ADD COLUMN "schoolId" TEXT;
UPDATE "Subject" SET "schoolId" = 'legacy_school';
ALTER TABLE "Subject" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "ClassSubject" ADD COLUMN "schoolId" TEXT;
UPDATE "ClassSubject" SET "schoolId" = 'legacy_school';
ALTER TABLE "ClassSubject" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Staff" ADD COLUMN "schoolId" TEXT;
UPDATE "Staff" SET "schoolId" = 'legacy_school';
ALTER TABLE "Staff" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Student" ADD COLUMN "schoolId" TEXT;
UPDATE "Student" SET "schoolId" = 'legacy_school';
ALTER TABLE "Student" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Guardian" ADD COLUMN "schoolId" TEXT;
UPDATE "Guardian" SET "schoolId" = 'legacy_school';
ALTER TABLE "Guardian" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "StudentGuardian" ADD COLUMN "schoolId" TEXT;
UPDATE "StudentGuardian" SET "schoolId" = 'legacy_school';
ALTER TABLE "StudentGuardian" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Enrollment" ADD COLUMN "schoolId" TEXT;
UPDATE "Enrollment" SET "schoolId" = 'legacy_school';
ALTER TABLE "Enrollment" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "AttendanceRecord" ADD COLUMN "schoolId" TEXT;
UPDATE "AttendanceRecord" SET "schoolId" = 'legacy_school';
ALTER TABLE "AttendanceRecord" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Exam" ADD COLUMN "schoolId" TEXT;
UPDATE "Exam" SET "schoolId" = 'legacy_school';
ALTER TABLE "Exam" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "ExamPaper" ADD COLUMN "schoolId" TEXT;
UPDATE "ExamPaper" SET "schoolId" = 'legacy_school';
ALTER TABLE "ExamPaper" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Mark" ADD COLUMN "schoolId" TEXT;
UPDATE "Mark" SET "schoolId" = 'legacy_school';
ALTER TABLE "Mark" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "GradeBand" ADD COLUMN "schoolId" TEXT;
UPDATE "GradeBand" SET "schoolId" = 'legacy_school';
ALTER TABLE "GradeBand" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "ReportCard" ADD COLUMN "schoolId" TEXT;
UPDATE "ReportCard" SET "schoolId" = 'legacy_school';
ALTER TABLE "ReportCard" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Period" ADD COLUMN "schoolId" TEXT;
UPDATE "Period" SET "schoolId" = 'legacy_school';
ALTER TABLE "Period" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "TimetableEntry" ADD COLUMN "schoolId" TEXT;
UPDATE "TimetableEntry" SET "schoolId" = 'legacy_school';
ALTER TABLE "TimetableEntry" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "FeeItem" ADD COLUMN "schoolId" TEXT;
UPDATE "FeeItem" SET "schoolId" = 'legacy_school';
ALTER TABLE "FeeItem" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "FeeStructure" ADD COLUMN "schoolId" TEXT;
UPDATE "FeeStructure" SET "schoolId" = 'legacy_school';
ALTER TABLE "FeeStructure" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Invoice" ADD COLUMN "schoolId" TEXT;
UPDATE "Invoice" SET "schoolId" = 'legacy_school';
ALTER TABLE "Invoice" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "InvoiceItem" ADD COLUMN "schoolId" TEXT;
UPDATE "InvoiceItem" SET "schoolId" = 'legacy_school';
ALTER TABLE "InvoiceItem" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Payment" ADD COLUMN "schoolId" TEXT;
UPDATE "Payment" SET "schoolId" = 'legacy_school';
ALTER TABLE "Payment" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Notice" ADD COLUMN "schoolId" TEXT;
UPDATE "Notice" SET "schoolId" = 'legacy_school';
ALTER TABLE "Notice" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "Notification" ADD COLUMN "schoolId" TEXT;
UPDATE "Notification" SET "schoolId" = 'legacy_school';
ALTER TABLE "Notification" ALTER COLUMN "schoolId" SET NOT NULL;

ALTER TABLE "ActivityLog" ADD COLUMN "schoolId" TEXT;
UPDATE "ActivityLog" SET "schoolId" = 'legacy_school';
ALTER TABLE "ActivityLog" ALTER COLUMN "schoolId" SET NOT NULL;

-- SchoolSettings: one row per school, keyed by schoolId. The identity/contact
-- columns were copied onto School above, so they can go now.
ALTER TABLE "SchoolSettings" DROP CONSTRAINT "SchoolSettings_single_row";
ALTER TABLE "SchoolSettings" ADD COLUMN "schoolId" TEXT;
UPDATE "SchoolSettings" SET "schoolId" = 'legacy_school';
ALTER TABLE "SchoolSettings" DROP CONSTRAINT "SchoolSettings_pkey",
DROP COLUMN "address",
DROP COLUMN "email",
DROP COLUMN "id",
DROP COLUMN "logoUrl",
DROP COLUMN "name",
DROP COLUMN "phone",
ALTER COLUMN "schoolId" SET NOT NULL,
ADD CONSTRAINT "SchoolSettings_pkey" PRIMARY KEY ("schoolId");

-- Every school has a settings row.
INSERT INTO "SchoolSettings" ("schoolId", "updatedAt")
SELECT s."id", CURRENT_TIMESTAMP FROM "School" s
WHERE NOT EXISTS (SELECT 1 FROM "SchoolSettings" ss WHERE ss."schoolId" = s."id");

-- ---------------------------------------------------------------------------
-- Indexes and compound (tenant-safe) foreign keys
-- ---------------------------------------------------------------------------
-- CreateIndex
CREATE UNIQUE INDEX "PlatformAdmin_email_key" ON "PlatformAdmin"("email");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPlan_code_key" ON "SubscriptionPlan"("code");

-- CreateIndex
CREATE INDEX "SubscriptionPlan_isActive_idx" ON "SubscriptionPlan"("isActive");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_createdAt_idx" ON "PlatformAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_schoolId_createdAt_idx" ON "PlatformAuditLog"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_adminId_idx" ON "PlatformAuditLog"("adminId");

-- CreateIndex
CREATE UNIQUE INDEX "School_code_key" ON "School"("code");


-- CreateIndex
CREATE INDEX "School_status_idx" ON "School"("status");

-- CreateIndex
CREATE INDEX "School_approvalStatus_idx" ON "School"("approvalStatus");

-- CreateIndex
CREATE INDEX "School_createdAt_idx" ON "School"("createdAt");

-- CreateIndex
CREATE INDEX "SchoolSubscription_schoolId_status_idx" ON "SchoolSubscription"("schoolId", "status");

-- CreateIndex
CREATE INDEX "SchoolSubscription_status_endDate_idx" ON "SchoolSubscription"("status", "endDate");

-- CreateIndex
CREATE INDEX "SchoolSubscription_planId_idx" ON "SchoolSubscription"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolSubscription_schoolId_id_key" ON "SchoolSubscription"("schoolId", "id");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_schoolId_status_idx" ON "SubscriptionPayment"("schoolId", "status");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_status_createdAt_idx" ON "SubscriptionPayment"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_subscriptionId_idx" ON "SubscriptionPayment"("subscriptionId");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_reference_idx" ON "SubscriptionPayment"("reference");

-- CreateIndex
CREATE INDEX "AcademicYear_schoolId_isCurrent_idx" ON "AcademicYear"("schoolId", "isCurrent");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicYear_schoolId_name_key" ON "AcademicYear"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicYear_schoolId_id_key" ON "AcademicYear"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ActivityLog_schoolId_createdAt_idx" ON "ActivityLog"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_schoolId_entity_entityId_idx" ON "ActivityLog"("schoolId", "entity", "entityId");

-- CreateIndex
CREATE INDEX "AttendanceRecord_schoolId_classId_date_idx" ON "AttendanceRecord"("schoolId", "classId", "date");

-- CreateIndex
CREATE INDEX "AttendanceRecord_schoolId_date_status_idx" ON "AttendanceRecord"("schoolId", "date", "status");

-- CreateIndex
CREATE INDEX "ClassSubject_schoolId_subjectId_idx" ON "ClassSubject"("schoolId", "subjectId");

-- CreateIndex
CREATE INDEX "ClassSubject_schoolId_teacherId_idx" ON "ClassSubject"("schoolId", "teacherId");

-- CreateIndex
CREATE INDEX "Enrollment_schoolId_classId_idx" ON "Enrollment"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "Enrollment_schoolId_academicYearId_idx" ON "Enrollment"("schoolId", "academicYearId");

-- CreateIndex
CREATE INDEX "Exam_schoolId_startDate_idx" ON "Exam"("schoolId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "Exam_schoolId_id_key" ON "Exam"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ExamPaper_schoolId_classId_idx" ON "ExamPaper"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "ExamPaper_schoolId_subjectId_idx" ON "ExamPaper"("schoolId", "subjectId");

-- CreateIndex
CREATE INDEX "ExamPaper_schoolId_date_idx" ON "ExamPaper"("schoolId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ExamPaper_schoolId_id_key" ON "ExamPaper"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FeeItem_schoolId_name_key" ON "FeeItem"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "FeeItem_schoolId_id_key" ON "FeeItem"("schoolId", "id");

-- CreateIndex
CREATE INDEX "FeeStructure_schoolId_feeItemId_idx" ON "FeeStructure"("schoolId", "feeItemId");

-- CreateIndex
CREATE INDEX "GradeBand_schoolId_phase_minScore_idx" ON "GradeBand"("schoolId", "phase", "minScore");

-- CreateIndex
CREATE UNIQUE INDEX "GradeBand_schoolId_phase_grade_key" ON "GradeBand"("schoolId", "phase", "grade");

-- CreateIndex
CREATE INDEX "Guardian_schoolId_lastName_firstName_idx" ON "Guardian"("schoolId", "lastName", "firstName");

-- CreateIndex
CREATE INDEX "Guardian_schoolId_phone_idx" ON "Guardian"("schoolId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "Guardian_schoolId_userId_key" ON "Guardian"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Guardian_schoolId_id_key" ON "Guardian"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Invoice_schoolId_termId_status_idx" ON "Invoice"("schoolId", "termId", "status");

-- CreateIndex
CREATE INDEX "Invoice_schoolId_issueDate_idx" ON "Invoice"("schoolId", "issueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_schoolId_invoiceNumber_key" ON "Invoice"("schoolId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_schoolId_id_key" ON "Invoice"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_schoolId_studentId_id_key" ON "Invoice"("schoolId", "studentId", "id");

-- CreateIndex
CREATE INDEX "InvoiceItem_schoolId_invoiceId_idx" ON "InvoiceItem"("schoolId", "invoiceId");

-- CreateIndex
CREATE INDEX "InvoiceItem_schoolId_feeItemId_idx" ON "InvoiceItem"("schoolId", "feeItemId");

-- CreateIndex
CREATE INDEX "Mark_schoolId_studentId_idx" ON "Mark"("schoolId", "studentId");

-- CreateIndex
CREATE INDEX "Notice_schoolId_publishedAt_idx" ON "Notice"("schoolId", "publishedAt");

-- CreateIndex
CREATE INDEX "Notice_schoolId_isPinned_idx" ON "Notice"("schoolId", "isPinned");

-- CreateIndex
CREATE INDEX "Notice_schoolId_classId_idx" ON "Notice"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "Notification_schoolId_createdAt_idx" ON "Notification"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_schoolId_studentId_idx" ON "Payment"("schoolId", "studentId");

-- CreateIndex
CREATE INDEX "Payment_schoolId_invoiceId_idx" ON "Payment"("schoolId", "invoiceId");

-- CreateIndex
CREATE INDEX "Payment_schoolId_paidAt_idx" ON "Payment"("schoolId", "paidAt");

-- CreateIndex
CREATE INDEX "Payment_schoolId_method_idx" ON "Payment"("schoolId", "method");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_schoolId_receiptNumber_key" ON "Payment"("schoolId", "receiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Period_schoolId_name_key" ON "Period"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Period_schoolId_sortOrder_key" ON "Period"("schoolId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Period_schoolId_id_key" ON "Period"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ReportCard_schoolId_termId_classId_idx" ON "ReportCard"("schoolId", "termId", "classId");

-- CreateIndex
CREATE INDEX "SchoolClass_schoolId_levelId_idx" ON "SchoolClass"("schoolId", "levelId");

-- CreateIndex
CREATE INDEX "SchoolClass_schoolId_classTeacherId_idx" ON "SchoolClass"("schoolId", "classTeacherId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClass_schoolId_id_key" ON "SchoolClass"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClass_schoolId_academicYearId_id_key" ON "SchoolClass"("schoolId", "academicYearId", "id");

-- CreateIndex
CREATE INDEX "Staff_schoolId_lastName_firstName_idx" ON "Staff"("schoolId", "lastName", "firstName");

-- CreateIndex
CREATE INDEX "Staff_schoolId_staffType_idx" ON "Staff"("schoolId", "staffType");

-- CreateIndex
CREATE INDEX "Staff_schoolId_status_idx" ON "Staff"("schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_schoolId_staffNumber_key" ON "Staff"("schoolId", "staffNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_schoolId_nationalId_key" ON "Staff"("schoolId", "nationalId");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_schoolId_userId_key" ON "Staff"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_schoolId_id_key" ON "Staff"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Student_schoolId_lastName_firstName_idx" ON "Student"("schoolId", "lastName", "firstName");

-- CreateIndex
CREATE INDEX "Student_schoolId_status_idx" ON "Student"("schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Student_schoolId_admissionNumber_key" ON "Student"("schoolId", "admissionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Student_schoolId_userId_key" ON "Student"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_schoolId_id_key" ON "Student"("schoolId", "id");

-- CreateIndex
CREATE INDEX "StudentGuardian_schoolId_guardianId_idx" ON "StudentGuardian"("schoolId", "guardianId");

-- CreateIndex
CREATE INDEX "Subject_schoolId_phase_idx" ON "Subject"("schoolId", "phase");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_schoolId_name_key" ON "Subject"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_schoolId_code_key" ON "Subject"("schoolId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_schoolId_id_key" ON "Subject"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Term_schoolId_isCurrent_idx" ON "Term"("schoolId", "isCurrent");

-- CreateIndex
CREATE UNIQUE INDEX "Term_schoolId_id_key" ON "Term"("schoolId", "id");

-- CreateIndex
CREATE INDEX "TimetableEntry_schoolId_subjectId_idx" ON "TimetableEntry"("schoolId", "subjectId");

-- CreateIndex
CREATE INDEX "TimetableEntry_schoolId_periodId_idx" ON "TimetableEntry"("schoolId", "periodId");

-- CreateIndex
CREATE INDEX "User_schoolId_role_idx" ON "User"("schoolId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "User_schoolId_email_key" ON "User"("schoolId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "User_schoolId_username_key" ON "User"("schoolId", "username");

-- CreateIndex
CREATE UNIQUE INDEX "User_schoolId_id_key" ON "User"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "PlatformAuditLog" ADD CONSTRAINT "PlatformAuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformAuditLog" ADD CONSTRAINT "PlatformAuditLog_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "School" ADD CONSTRAINT "School_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolSettings" ADD CONSTRAINT "SchoolSettings_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_schoolId_previousSubscriptionId_fkey" FOREIGN KEY ("schoolId", "previousSubscriptionId") REFERENCES "SchoolSubscription"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_activatedById_fkey" FOREIGN KEY ("activatedById") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_schoolId_subscriptionId_fkey" FOREIGN KEY ("schoolId", "subscriptionId") REFERENCES "SchoolSubscription"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_schoolId_submittedById_fkey" FOREIGN KEY ("schoolId", "submittedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Term" ADD CONSTRAINT "Term_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Term" ADD CONSTRAINT "Term_schoolId_academicYearId_fkey" FOREIGN KEY ("schoolId", "academicYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_schoolId_academicYearId_fkey" FOREIGN KEY ("schoolId", "academicYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_schoolId_classTeacherId_fkey" FOREIGN KEY ("schoolId", "classTeacherId") REFERENCES "Staff"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSubject" ADD CONSTRAINT "ClassSubject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSubject" ADD CONSTRAINT "ClassSubject_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSubject" ADD CONSTRAINT "ClassSubject_schoolId_subjectId_fkey" FOREIGN KEY ("schoolId", "subjectId") REFERENCES "Subject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSubject" ADD CONSTRAINT "ClassSubject_schoolId_teacherId_fkey" FOREIGN KEY ("schoolId", "teacherId") REFERENCES "Staff"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_schoolId_guardianId_fkey" FOREIGN KEY ("schoolId", "guardianId") REFERENCES "Guardian"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_schoolId_academicYearId_classId_fkey" FOREIGN KEY ("schoolId", "academicYearId", "classId") REFERENCES "SchoolClass"("schoolId", "academicYearId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_schoolId_academicYearId_fkey" FOREIGN KEY ("schoolId", "academicYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_recordedById_fkey" FOREIGN KEY ("schoolId", "recordedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_schoolId_examId_fkey" FOREIGN KEY ("schoolId", "examId") REFERENCES "Exam"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_schoolId_subjectId_fkey" FOREIGN KEY ("schoolId", "subjectId") REFERENCES "Subject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_schoolId_paperId_fkey" FOREIGN KEY ("schoolId", "paperId") REFERENCES "ExamPaper"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_schoolId_enteredById_fkey" FOREIGN KEY ("schoolId", "enteredById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeBand" ADD CONSTRAINT "GradeBand_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Period" ADD CONSTRAINT "Period_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_periodId_fkey" FOREIGN KEY ("schoolId", "periodId") REFERENCES "Period"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_subjectId_fkey" FOREIGN KEY ("schoolId", "subjectId") REFERENCES "Subject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_teacherId_fkey" FOREIGN KEY ("schoolId", "teacherId") REFERENCES "Staff"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeItem" ADD CONSTRAINT "FeeItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_schoolId_feeItemId_fkey" FOREIGN KEY ("schoolId", "feeItemId") REFERENCES "FeeItem"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_createdById_fkey" FOREIGN KEY ("schoolId", "createdById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_schoolId_invoiceId_fkey" FOREIGN KEY ("schoolId", "invoiceId") REFERENCES "Invoice"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_schoolId_feeItemId_fkey" FOREIGN KEY ("schoolId", "feeItemId") REFERENCES "FeeItem"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_studentId_invoiceId_fkey" FOREIGN KEY ("schoolId", "studentId", "invoiceId") REFERENCES "Invoice"("schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_receivedById_fkey" FOREIGN KEY ("schoolId", "receivedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_authorId_fkey" FOREIGN KEY ("schoolId", "authorId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_schoolId_actorId_fkey" FOREIGN KEY ("schoolId", "actorId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Data rules Prisma cannot express.
-- ---------------------------------------------------------------------------
ALTER TABLE "School" ADD CONSTRAINT "School_code_check" CHECK ("code" ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$');
-- Only an approved school can be active; approval and rejection are dated.
ALTER TABLE "School" ADD CONSTRAINT "School_active_requires_approval" CHECK ("status" <> 'active' OR "approvalStatus" = 'approved');
ALTER TABLE "School" ADD CONSTRAINT "School_approved_dated" CHECK ("approvalStatus" <> 'approved' OR "approvedAt" IS NOT NULL);
ALTER TABLE "School" ADD CONSTRAINT "School_rejected_dated" CHECK ("approvalStatus" <> 'rejected' OR "rejectedAt" IS NOT NULL);

ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_amounts_check" CHECK ("priceCents" >= 0 AND "registrationFeeCents" >= 0);
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_duration_check" CHECK ("durationMonths" BETWEEN 1 AND 60);
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_maxStudents_check" CHECK ("maxStudents" IS NULL OR "maxStudents" > 0);

ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_amount_check" CHECK ("amountCents" >= 0);
-- An active or expired subscription has a period.
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_period_check" CHECK (
  ("status" NOT IN ('active', 'expired') OR ("startDate" IS NOT NULL AND "endDate" IS NOT NULL))
  AND ("startDate" IS NULL OR "endDate" IS NULL OR "endDate" >= "startDate")
);
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_not_own_renewal" CHECK ("previousSubscriptionId" IS NULL OR "previousSubscriptionId" <> "id");

ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_amount_check" CHECK ("amountCents" > 0);
-- A reviewed payment records who reviewed it and when; a rejection gives a reason.
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_review_check" CHECK (
  ("status" = 'pending' OR ("reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL))
  AND ("status" <> 'rejected' OR "rejectionReason" IS NOT NULL)
);
