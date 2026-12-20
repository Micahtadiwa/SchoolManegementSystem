-- CreateEnum
CREATE TYPE "TeachingModel" AS ENUM ('class_teacher', 'subject_teacher', 'hybrid');

-- AlterTable
ALTER TABLE "SchoolSettings" ADD COLUMN     "teaching" JSONB;

-- AlterTable
ALTER TABLE "SchoolClass" ADD COLUMN     "teachingModel" "TeachingModel";

-- CreateTable
CREATE TABLE "ClassSubjectTeacher" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classSubjectId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassSubjectTeacher_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassSubjectTeacher_schoolId_staffId_idx" ON "ClassSubjectTeacher"("schoolId", "staffId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassSubjectTeacher_classSubjectId_staffId_key" ON "ClassSubjectTeacher"("classSubjectId", "staffId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassSubject_schoolId_id_key" ON "ClassSubject"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "ClassSubjectTeacher" ADD CONSTRAINT "ClassSubjectTeacher_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSubjectTeacher" ADD CONSTRAINT "ClassSubjectTeacher_schoolId_classSubjectId_fkey" FOREIGN KEY ("schoolId", "classSubjectId") REFERENCES "ClassSubject"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSubjectTeacher" ADD CONSTRAINT "ClassSubjectTeacher_schoolId_staffId_fkey" FOREIGN KEY ("schoolId", "staffId") REFERENCES "Staff"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

