-- Students module: nationality, national ID, medical fields and archiving on
-- Student; emergency contact flag on StudentGuardian; student photos,
-- documents and class-transfer history. Additive only: no existing data changes.

-- CreateEnum
CREATE TYPE "StudentDocumentType" AS ENUM ('birth_certificate', 'previous_report', 'transfer_letter', 'medical_record', 'id_document', 'other');


-- AlterEnum
ALTER TYPE "StudentStatus" ADD VALUE 'withdrawn';

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "allergies" VARCHAR(500),
ADD COLUMN     "archiveReason" VARCHAR(500),
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "medicalConditions" VARCHAR(1000),
ADD COLUMN     "medication" VARCHAR(500),
ADD COLUMN     "nationalId" VARCHAR(50),
ADD COLUMN     "nationality" VARCHAR(60);

-- AlterTable
ALTER TABLE "StudentGuardian" ADD COLUMN     "isEmergencyContact" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "StudentPhoto" (
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "mimeType" VARCHAR(30) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentPhoto_pkey" PRIMARY KEY ("schoolId","studentId")
);

-- CreateTable
CREATE TABLE "StudentDocument" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "StudentDocumentType" NOT NULL DEFAULT 'other',
    "title" VARCHAR(150) NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(50) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassTransfer" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "fromClassId" TEXT,
    "toClassId" TEXT NOT NULL,
    "reason" VARCHAR(300),
    "effectiveDate" DATE NOT NULL,
    "transferredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentDocument_schoolId_studentId_idx" ON "StudentDocument"("schoolId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentDocument_schoolId_id_key" ON "StudentDocument"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ClassTransfer_schoolId_studentId_createdAt_idx" ON "ClassTransfer"("schoolId", "studentId", "createdAt");

-- CreateIndex
CREATE INDEX "Student_schoolId_archivedAt_idx" ON "Student"("schoolId", "archivedAt");

-- CreateIndex
CREATE INDEX "Student_schoolId_admissionDate_idx" ON "Student"("schoolId", "admissionDate");

-- CreateIndex
CREATE UNIQUE INDEX "Student_schoolId_nationalId_key" ON "Student"("schoolId", "nationalId");

-- AddForeignKey
ALTER TABLE "StudentPhoto" ADD CONSTRAINT "StudentPhoto_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentPhoto" ADD CONSTRAINT "StudentPhoto_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDocument" ADD CONSTRAINT "StudentDocument_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDocument" ADD CONSTRAINT "StudentDocument_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDocument" ADD CONSTRAINT "StudentDocument_schoolId_uploadedById_fkey" FOREIGN KEY ("schoolId", "uploadedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTransfer" ADD CONSTRAINT "ClassTransfer_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTransfer" ADD CONSTRAINT "ClassTransfer_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTransfer" ADD CONSTRAINT "ClassTransfer_schoolId_academicYearId_fkey" FOREIGN KEY ("schoolId", "academicYearId") REFERENCES "AcademicYear"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTransfer" ADD CONSTRAINT "ClassTransfer_schoolId_fromClassId_fkey" FOREIGN KEY ("schoolId", "fromClassId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTransfer" ADD CONSTRAINT "ClassTransfer_schoolId_toClassId_fkey" FOREIGN KEY ("schoolId", "toClassId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTransfer" ADD CONSTRAINT "ClassTransfer_schoolId_transferredById_fkey" FOREIGN KEY ("schoolId", "transferredById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

