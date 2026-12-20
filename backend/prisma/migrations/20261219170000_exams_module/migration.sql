-- Examinations module. Exam and ExamPaper were empty when this was written,
-- so changing ExamType and dropping ExamPaper.classId / room loses no data.
-- New: the classes of an exam and of a paper, paper documents, venues,
-- timetable sittings with invigilators, and the publication history.

-- The enum changes are guarded so the file can be re-run after a partial apply
-- (and still works on a fresh database). No BEGIN/COMMIT: the whole file is one transaction.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamStatus') THEN
    CREATE TYPE "ExamStatus" AS ENUM ('draft', 'pending_approval', 'published', 'updated', 'cancelled');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamPaperStatus') THEN
    CREATE TYPE "ExamPaperStatus" AS ENUM ('draft', 'ready', 'approved', 'archived');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ExamType' AND e.enumlabel = 'weekly_test') THEN
    CREATE TYPE "ExamType_new" AS ENUM ('weekly_test', 'monthly_test', 'topic_test', 'midterm', 'end_of_term', 'mock', 'final');
    ALTER TABLE "Exam" ALTER COLUMN "type" TYPE "ExamType_new" USING ("type"::text::"ExamType_new");
    ALTER TYPE "ExamType" RENAME TO "ExamType_old";
    ALTER TYPE "ExamType_new" RENAME TO "ExamType";
    DROP TYPE "ExamType_old";
  END IF;
END $$;




-- DropForeignKey
ALTER TABLE "ExamPaper" DROP CONSTRAINT "ExamPaper_schoolId_classId_fkey";

-- DropIndex
DROP INDEX "ExamPaper_examId_classId_subjectId_key";

-- DropIndex
DROP INDEX "ExamPaper_schoolId_classId_idx";

-- AlterTable
ALTER TABLE "Exam" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "cancelReason" VARCHAR(500),
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "description" VARCHAR(1000),
ADD COLUMN     "hasUnpublishedChanges" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "status" "ExamStatus" NOT NULL DEFAULT 'draft';

-- AlterTable
ALTER TABLE "ExamPaper" DROP COLUMN "classId",
DROP COLUMN "room",
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "endTime" VARCHAR(5),
ADD COLUMN     "instructions" VARCHAR(2000),
ADD COLUMN     "levelId" INTEGER NOT NULL,
ADD COLUMN     "paperNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "status" "ExamPaperStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN     "title" VARCHAR(150);

-- CreateTable
CREATE TABLE "ExamClass" (
    "schoolId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,

    CONSTRAINT "ExamClass_pkey" PRIMARY KEY ("examId","classId")
);

-- CreateTable
CREATE TABLE "ExamPaperClass" (
    "schoolId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,

    CONSTRAINT "ExamPaperClass_pkey" PRIMARY KEY ("paperId","classId")
);

-- CreateTable
CREATE TABLE "ExamPaperDocument" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(50) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamPaperDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamVenue" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "location" VARCHAR(150),
    "notes" VARCHAR(500),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamVenue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamSession" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "venueId" TEXT,
    "notes" VARCHAR(300),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamSessionClass" (
    "schoolId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,

    CONSTRAINT "ExamSessionClass_pkey" PRIMARY KEY ("sessionId","classId")
);

-- CreateTable
CREATE TABLE "ExamInvigilator" (
    "schoolId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "isChief" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ExamInvigilator_pkey" PRIMARY KEY ("sessionId","staffId")
);

-- CreateTable
CREATE TABLE "ExamPublication" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changes" JSONB,
    "note" VARCHAR(500),
    "notified" INTEGER NOT NULL DEFAULT 0,
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamPublication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamClass_schoolId_classId_idx" ON "ExamClass"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "ExamPaperClass_schoolId_classId_idx" ON "ExamPaperClass"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "ExamPaperDocument_schoolId_paperId_idx" ON "ExamPaperDocument"("schoolId", "paperId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamPaperDocument_schoolId_id_key" ON "ExamPaperDocument"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ExamVenue_schoolId_code_key" ON "ExamVenue"("schoolId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ExamVenue_schoolId_id_key" ON "ExamVenue"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ExamSession_schoolId_paperId_idx" ON "ExamSession"("schoolId", "paperId");

-- CreateIndex
CREATE INDEX "ExamSession_schoolId_venueId_idx" ON "ExamSession"("schoolId", "venueId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamSession_schoolId_id_key" ON "ExamSession"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ExamSessionClass_schoolId_classId_idx" ON "ExamSessionClass"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "ExamInvigilator_schoolId_staffId_idx" ON "ExamInvigilator"("schoolId", "staffId");

-- CreateIndex
CREATE INDEX "ExamPublication_schoolId_createdAt_idx" ON "ExamPublication"("schoolId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamPublication_examId_version_key" ON "ExamPublication"("examId", "version");

-- CreateIndex
CREATE INDEX "Exam_schoolId_status_idx" ON "Exam"("schoolId", "status");

-- CreateIndex
CREATE INDEX "Exam_schoolId_archivedAt_idx" ON "Exam"("schoolId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamPaper_examId_subjectId_levelId_paperNumber_key" ON "ExamPaper"("examId", "subjectId", "levelId", "paperNumber");

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_schoolId_createdById_fkey" FOREIGN KEY ("schoolId", "createdById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamClass" ADD CONSTRAINT "ExamClass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamClass" ADD CONSTRAINT "ExamClass_schoolId_examId_fkey" FOREIGN KEY ("schoolId", "examId") REFERENCES "Exam"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamClass" ADD CONSTRAINT "ExamClass_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "ClassLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_schoolId_createdById_fkey" FOREIGN KEY ("schoolId", "createdById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaperClass" ADD CONSTRAINT "ExamPaperClass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaperClass" ADD CONSTRAINT "ExamPaperClass_schoolId_paperId_fkey" FOREIGN KEY ("schoolId", "paperId") REFERENCES "ExamPaper"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaperClass" ADD CONSTRAINT "ExamPaperClass_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaperDocument" ADD CONSTRAINT "ExamPaperDocument_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaperDocument" ADD CONSTRAINT "ExamPaperDocument_schoolId_paperId_fkey" FOREIGN KEY ("schoolId", "paperId") REFERENCES "ExamPaper"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPaperDocument" ADD CONSTRAINT "ExamPaperDocument_schoolId_uploadedById_fkey" FOREIGN KEY ("schoolId", "uploadedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamVenue" ADD CONSTRAINT "ExamVenue_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSession" ADD CONSTRAINT "ExamSession_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSession" ADD CONSTRAINT "ExamSession_schoolId_paperId_fkey" FOREIGN KEY ("schoolId", "paperId") REFERENCES "ExamPaper"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSession" ADD CONSTRAINT "ExamSession_schoolId_venueId_fkey" FOREIGN KEY ("schoolId", "venueId") REFERENCES "ExamVenue"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSessionClass" ADD CONSTRAINT "ExamSessionClass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSessionClass" ADD CONSTRAINT "ExamSessionClass_schoolId_sessionId_fkey" FOREIGN KEY ("schoolId", "sessionId") REFERENCES "ExamSession"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamSessionClass" ADD CONSTRAINT "ExamSessionClass_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamInvigilator" ADD CONSTRAINT "ExamInvigilator_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamInvigilator" ADD CONSTRAINT "ExamInvigilator_schoolId_sessionId_fkey" FOREIGN KEY ("schoolId", "sessionId") REFERENCES "ExamSession"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamInvigilator" ADD CONSTRAINT "ExamInvigilator_schoolId_staffId_fkey" FOREIGN KEY ("schoolId", "staffId") REFERENCES "Staff"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPublication" ADD CONSTRAINT "ExamPublication_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPublication" ADD CONSTRAINT "ExamPublication_schoolId_examId_fkey" FOREIGN KEY ("schoolId", "examId") REFERENCES "Exam"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamPublication" ADD CONSTRAINT "ExamPublication_schoolId_publishedById_fkey" FOREIGN KEY ("schoolId", "publishedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the API also checks. Exam_dates_check, ExamPaper_maxMark_check,
-- ExamPaper_duration_check and ExamPaper_startTime_check already exist
-- (migration 20261214010000_school_modules).
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_paperNumber_check" CHECK ("paperNumber" BETWEEN 1 AND 9);
ALTER TABLE "ExamPaper" ADD CONSTRAINT "ExamPaper_endTime_check" CHECK (
  ("endTime" IS NULL OR "endTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("startTime" IS NULL OR "endTime" IS NULL OR "endTime" > "startTime"));
ALTER TABLE "ExamVenue" ADD CONSTRAINT "ExamVenue_capacity_check" CHECK ("capacity" > 0);
