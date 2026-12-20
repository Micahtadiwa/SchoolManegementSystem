-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('classroom', 'science_lab', 'computer_lab', 'library', 'sports', 'hall', 'other');

-- CreateEnum
CREATE TYPE "PeriodKind" AS ENUM ('lesson', 'break', 'lunch', 'assembly', 'other');

-- CreateEnum
CREATE TYPE "TimetableStatus" AS ENUM ('draft', 'published', 'archived');

-- DropIndex
DROP INDEX "Period_schoolId_sortOrder_key";

-- DropIndex
DROP INDEX "TimetableEntry_classId_day_periodId_key";

-- DropIndex
DROP INDEX "TimetableEntry_teacherId_day_periodId_key";

-- AlterTable
ALTER TABLE "ExamVenue" ADD COLUMN     "roomType" "RoomType" NOT NULL DEFAULT 'classroom';

-- AlterTable
ALTER TABLE "Period" DROP COLUMN "isBreak",
DROP COLUMN "sortOrder",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "kind" "PeriodKind" NOT NULL DEFAULT 'lesson',
ADD COLUMN     "number" INTEGER,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "SchoolSettings" ADD COLUMN     "schoolDays" "Weekday"[] DEFAULT ARRAY['monday', 'tuesday', 'wednesday', 'thursday', 'friday']::"Weekday"[],
ADD COLUMN     "timetableRoomRequired" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TimetableEntry" DROP COLUMN "room",
ADD COLUMN     "roomId" TEXT,
ADD COLUMN     "timetableId" TEXT NOT NULL,
ADD COLUMN     "updatedById" TEXT;

-- CreateTable
CREATE TABLE "Timetable" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "status" "TimetableStatus" NOT NULL DEFAULT 'draft',
    "notes" VARCHAR(500),
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "changedSincePublish" BOOLEAN NOT NULL DEFAULT false,
    "lastChangedAt" TIMESTAMP(3),
    "lastChangedById" TEXT,
    "archivedAt" TIMESTAMP(3),
    "archivedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Timetable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Timetable_schoolId_status_idx" ON "Timetable"("schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Timetable_schoolId_termId_key" ON "Timetable"("schoolId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "Timetable_schoolId_id_key" ON "Timetable"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Period_schoolId_startTime_idx" ON "Period"("schoolId", "startTime");

-- CreateIndex
CREATE UNIQUE INDEX "Period_schoolId_number_key" ON "Period"("schoolId", "number");

-- CreateIndex
CREATE INDEX "TimetableEntry_schoolId_teacherId_idx" ON "TimetableEntry"("schoolId", "teacherId");

-- CreateIndex
CREATE INDEX "TimetableEntry_schoolId_roomId_idx" ON "TimetableEntry"("schoolId", "roomId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableEntry_timetableId_classId_day_periodId_key" ON "TimetableEntry"("timetableId", "classId", "day", "periodId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableEntry_timetableId_teacherId_day_periodId_key" ON "TimetableEntry"("timetableId", "teacherId", "day", "periodId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableEntry_timetableId_roomId_day_periodId_key" ON "TimetableEntry"("timetableId", "roomId", "day", "periodId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableEntry_schoolId_id_key" ON "TimetableEntry"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_schoolId_publishedById_fkey" FOREIGN KEY ("schoolId", "publishedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_schoolId_lastChangedById_fkey" FOREIGN KEY ("schoolId", "lastChangedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_schoolId_archivedById_fkey" FOREIGN KEY ("schoolId", "archivedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_timetableId_fkey" FOREIGN KEY ("schoolId", "timetableId") REFERENCES "Timetable"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_roomId_fkey" FOREIGN KEY ("schoolId", "roomId") REFERENCES "ExamVenue"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_updatedById_fkey" FOREIGN KEY ("schoolId", "updatedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Checks (Prisma can't declare them). Period_times_check (HH:MM, end after start) already exists from 20261214010000_school_modules.
ALTER TABLE "Period" ADD CONSTRAINT "Period_number_check" CHECK ("number" IS NULL OR "number" BETWEEN 1 AND 99);
ALTER TABLE "SchoolSettings" ADD CONSTRAINT "SchoolSettings_schoolDays_check" CHECK ("schoolDays" IS NOT NULL AND cardinality("schoolDays") >= 1);
-- Published / archived bookkeeping stays consistent.
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_archived_check" CHECK (("status" = 'archived') = ("archivedAt" IS NOT NULL));
