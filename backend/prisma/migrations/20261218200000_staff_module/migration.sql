-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('permanent', 'contract', 'temporary', 'part_time');

-- CreateEnum
CREATE TYPE "DepartmentKind" AS ENUM ('academic', 'support');

-- CreateEnum
CREATE TYPE "StaffDocumentType" AS ENUM ('cv', 'qualification', 'contract', 'id_document', 'police_clearance', 'medical', 'other');

-- AlterEnum
ALTER TYPE "StaffStatus" ADD VALUE 'suspended';

-- AlterTable
ALTER TABLE "Staff" ADD COLUMN     "altPhone" VARCHAR(50),
ADD COLUMN     "archiveReason" VARCHAR(500),
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "contractEnd" DATE,
ADD COLUMN     "contractStart" DATE,
ADD COLUMN     "departmentId" TEXT,
ADD COLUMN     "emergencyContactName" VARCHAR(150),
ADD COLUMN     "emergencyContactPhone" VARCHAR(50),
ADD COLUMN     "emergencyContactRelationship" VARCHAR(30),
ADD COLUMN     "employmentType" "EmploymentType" NOT NULL DEFAULT 'permanent',
ADD COLUMN     "middleName" VARCHAR(100);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "kind" "DepartmentKind" NOT NULL DEFAULT 'support',
    "description" VARCHAR(300),
    "headId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffPhoto" (
    "schoolId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "mimeType" VARCHAR(30) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffPhoto_pkey" PRIMARY KEY ("schoolId","staffId")
);

-- CreateTable
CREATE TABLE "StaffDocument" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "type" "StaffDocumentType" NOT NULL DEFAULT 'other',
    "title" VARCHAR(150) NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(50) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffHistory" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "summary" VARCHAR(255) NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Department_schoolId_isActive_idx" ON "Department"("schoolId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Department_schoolId_name_key" ON "Department"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Department_schoolId_id_key" ON "Department"("schoolId", "id");

-- CreateIndex
CREATE INDEX "StaffDocument_schoolId_staffId_idx" ON "StaffDocument"("schoolId", "staffId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffDocument_schoolId_id_key" ON "StaffDocument"("schoolId", "id");

-- CreateIndex
CREATE INDEX "StaffHistory_schoolId_staffId_createdAt_idx" ON "StaffHistory"("schoolId", "staffId", "createdAt");

-- CreateIndex
CREATE INDEX "StaffHistory_schoolId_createdAt_idx" ON "StaffHistory"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "Staff_schoolId_departmentId_idx" ON "Staff"("schoolId", "departmentId");

-- CreateIndex
CREATE INDEX "Staff_schoolId_archivedAt_idx" ON "Staff"("schoolId", "archivedAt");

-- AddForeignKey
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_schoolId_departmentId_fkey" FOREIGN KEY ("schoolId", "departmentId") REFERENCES "Department"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_schoolId_headId_fkey" FOREIGN KEY ("schoolId", "headId") REFERENCES "Staff"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPhoto" ADD CONSTRAINT "StaffPhoto_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPhoto" ADD CONSTRAINT "StaffPhoto_schoolId_staffId_fkey" FOREIGN KEY ("schoolId", "staffId") REFERENCES "Staff"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDocument" ADD CONSTRAINT "StaffDocument_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDocument" ADD CONSTRAINT "StaffDocument_schoolId_staffId_fkey" FOREIGN KEY ("schoolId", "staffId") REFERENCES "Staff"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDocument" ADD CONSTRAINT "StaffDocument_schoolId_uploadedById_fkey" FOREIGN KEY ("schoolId", "uploadedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffHistory" ADD CONSTRAINT "StaffHistory_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffHistory" ADD CONSTRAINT "StaffHistory_schoolId_staffId_fkey" FOREIGN KEY ("schoolId", "staffId") REFERENCES "Staff"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffHistory" ADD CONSTRAINT "StaffHistory_schoolId_actorId_fkey" FOREIGN KEY ("schoolId", "actorId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

