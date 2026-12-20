-- Classes & Subjects module (additive only).

-- CreateEnum
CREATE TYPE "PromotionOutcome" AS ENUM ('promoted', 'repeated', 'graduated', 'transferred', 'withdrawn');

-- AlterTable
ALTER TABLE "AcademicYear" ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SchoolClass" ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SchoolLevel" (
    "schoolId" TEXT NOT NULL,
    "levelId" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "description" VARCHAR(300),
    "graduates" BOOLEAN NOT NULL DEFAULT false,
    "promotesToId" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolLevel_pkey" PRIMARY KEY ("schoolId","levelId")
);

-- CreateTable
CREATE TABLE "SubjectOffering" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "levelId" INTEGER NOT NULL,
    "subjectId" TEXT NOT NULL,
    "isCompulsory" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubjectOffering_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Promotion" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "batchId" VARCHAR(30) NOT NULL,
    "studentId" TEXT NOT NULL,
    "fromYearId" TEXT NOT NULL,
    "fromClassId" TEXT NOT NULL,
    "toYearId" TEXT,
    "toClassId" TEXT,
    "outcome" "PromotionOutcome" NOT NULL,
    "note" VARCHAR(300),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubjectOffering_schoolId_subjectId_idx" ON "SubjectOffering"("schoolId", "subjectId");

-- CreateIndex
CREATE INDEX "SubjectOffering_schoolId_academicYearId_levelId_idx" ON "SubjectOffering"("schoolId", "academicYearId", "levelId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectOffering_academicYearId_levelId_subjectId_key" ON "SubjectOffering"("academicYearId", "levelId", "subjectId");

-- CreateIndex
CREATE INDEX "Promotion_schoolId_fromYearId_idx" ON "Promotion"("schoolId", "fromYearId");

-- CreateIndex
CREATE INDEX "Promotion_schoolId_toYearId_idx" ON "Promotion"("schoolId", "toYearId");

-- CreateIndex
CREATE INDEX "Promotion_schoolId_batchId_idx" ON "Promotion"("schoolId", "batchId");

-- CreateIndex
CREATE UNIQUE INDEX "Promotion_studentId_fromYearId_key" ON "Promotion"("studentId", "fromYearId");

-- AddForeignKey
ALTER TABLE "SchoolLevel" ADD CONSTRAINT "SchoolLevel_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolLevel" ADD CONSTRAINT "SchoolLevel_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "ClassLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolLevel" ADD CONSTRAINT "SchoolLevel_promotesToId_fkey" FOREIGN KEY ("promotesToId") REFERENCES "ClassLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectOffering" ADD CONSTRAINT "SubjectOffering_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectOffering" ADD CONSTRAINT "SubjectOffering_schoolId_academicYearId_fkey" FOREIGN KEY ("schoolId", "academicYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectOffering" ADD CONSTRAINT "SubjectOffering_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "ClassLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectOffering" ADD CONSTRAINT "SubjectOffering_schoolId_subjectId_fkey" FOREIGN KEY ("schoolId", "subjectId") REFERENCES "Subject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_fromYearId_fkey" FOREIGN KEY ("schoolId", "fromYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_fromClassId_fkey" FOREIGN KEY ("schoolId", "fromClassId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_toYearId_fkey" FOREIGN KEY ("schoolId", "toYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_toClassId_fkey" FOREIGN KEY ("schoolId", "toClassId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_schoolId_createdById_fkey" FOREIGN KEY ("schoolId", "createdById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One active academic year per school. Prisma can't declare partial indexes:
-- keep this when writing later migrations from a diff.
CREATE UNIQUE INDEX "AcademicYear_one_current_per_school" ON "AcademicYear"("schoolId") WHERE "isCurrent";

-- (SchoolClass_capacity_check, capacity > 0, already exists from 20261214010000_school_modules.)

-- A promotion into a class names the year too, and a leaver has neither.
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_destination_check" CHECK (
  ("outcome" IN ('promoted', 'repeated') AND "toYearId" IS NOT NULL AND "toClassId" IS NOT NULL)
  OR ("outcome" IN ('graduated', 'transferred', 'withdrawn') AND "toYearId" IS NULL AND "toClassId" IS NULL)
);
