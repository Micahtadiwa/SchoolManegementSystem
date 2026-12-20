-- Notices & Announcements: reuse the (empty, unused) Notice table; its old audience / classId
-- columns are replaced by NoticeTarget rows. Recipients and read receipts in NoticeRecipient.

-- CreateEnum
CREATE TYPE "NoticeCategory" AS ENUM ('general', 'academic', 'examination', 'fees', 'events', 'meetings', 'emergency', 'other');

-- CreateEnum
CREATE TYPE "NoticePriority" AS ENUM ('normal', 'important', 'urgent');

-- CreateEnum
CREATE TYPE "NoticeStatus" AS ENUM ('draft', 'scheduled', 'published', 'archived');

-- CreateEnum
CREATE TYPE "NoticeTargetKind" AS ENUM ('everyone', 'staff', 'parents', 'students', 'level', 'class', 'student', 'guardian', 'staff_member');

-- DropForeignKey
ALTER TABLE "Notice" DROP CONSTRAINT "Notice_schoolId_classId_fkey";

-- DropIndex
DROP INDEX "Notice_schoolId_classId_idx";

-- DropIndex
DROP INDEX "Notice_schoolId_publishedAt_idx";

-- AlterTable
ALTER TABLE "Notice" DROP COLUMN "audience",
DROP COLUMN "classId",
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" TEXT,
ADD COLUMN     "category" "NoticeCategory" NOT NULL DEFAULT 'general',
ADD COLUMN     "notifiedAt" TIMESTAMP(3),
ADD COLUMN     "notifyVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pinnedAt" TIMESTAMP(3),
ADD COLUMN     "priority" "NoticePriority" NOT NULL DEFAULT 'normal',
ADD COLUMN     "publisherName" VARCHAR(100),
ADD COLUMN     "status" "NoticeStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "SchoolSettings" ADD COLUMN     "notices" JSONB;

-- CreateTable
CREATE TABLE "NoticeTarget" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "kind" "NoticeTargetKind" NOT NULL,
    "levelId" INTEGER,
    "classId" TEXT,
    "studentId" TEXT,
    "guardianId" TEXT,
    "staffId" TEXT,
    "includeStudents" BOOLEAN NOT NULL DEFAULT true,
    "includeParents" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "NoticeTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeAttachment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "fileName" VARCHAR(200) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "isImage" BOOLEAN NOT NULL DEFAULT false,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoticeAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeRecipient" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "classId" VARCHAR(30),
    "className" VARCHAR(100),
    "levelId" INTEGER,
    "via" VARCHAR(200),
    "readAt" TIMESTAMP(3),
    "lastViewedAt" TIMESTAMP(3),
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoticeRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NoticeTarget_schoolId_noticeId_idx" ON "NoticeTarget"("schoolId", "noticeId");

-- CreateIndex
CREATE INDEX "NoticeAttachment_schoolId_noticeId_idx" ON "NoticeAttachment"("schoolId", "noticeId");

-- CreateIndex
CREATE INDEX "NoticeRecipient_schoolId_userId_readAt_idx" ON "NoticeRecipient"("schoolId", "userId", "readAt");

-- CreateIndex
CREATE INDEX "NoticeRecipient_schoolId_noticeId_readAt_idx" ON "NoticeRecipient"("schoolId", "noticeId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "NoticeRecipient_noticeId_userId_key" ON "NoticeRecipient"("noticeId", "userId");

-- CreateIndex
CREATE INDEX "Notice_schoolId_status_publishedAt_idx" ON "Notice"("schoolId", "status", "publishedAt");

-- CreateIndex
CREATE INDEX "Notice_schoolId_authorId_idx" ON "Notice"("schoolId", "authorId");

-- CreateIndex
CREATE UNIQUE INDEX "Notice_schoolId_id_key" ON "Notice"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_updatedById_fkey" FOREIGN KEY ("schoolId", "updatedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_archivedById_fkey" FOREIGN KEY ("schoolId", "archivedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_noticeId_fkey" FOREIGN KEY ("schoolId", "noticeId") REFERENCES "Notice"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "ClassLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_guardianId_fkey" FOREIGN KEY ("schoolId", "guardianId") REFERENCES "Guardian"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_staffId_fkey" FOREIGN KEY ("schoolId", "staffId") REFERENCES "Staff"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAttachment" ADD CONSTRAINT "NoticeAttachment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAttachment" ADD CONSTRAINT "NoticeAttachment_schoolId_noticeId_fkey" FOREIGN KEY ("schoolId", "noticeId") REFERENCES "Notice"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAttachment" ADD CONSTRAINT "NoticeAttachment_schoolId_uploadedById_fkey" FOREIGN KEY ("schoolId", "uploadedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_schoolId_noticeId_fkey" FOREIGN KEY ("schoolId", "noticeId") REFERENCES "Notice"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Workflow and data checks
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_archived_check" CHECK (("status" = 'archived') = ("archivedAt" IS NOT NULL));
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_published_check" CHECK ("status" = 'draft' OR "publishedAt" IS NOT NULL);
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_expiry_check" CHECK ("expiresAt" IS NULL OR "publishedAt" IS NULL OR "expiresAt" > "publishedAt");
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_pinned_check" CHECK ("isPinned" = ("pinnedAt" IS NOT NULL));
ALTER TABLE "NoticeAttachment" ADD CONSTRAINT "NoticeAttachment_size_check" CHECK ("byteSize" > 0 AND "byteSize" <= 5242880 AND octet_length("data") = "byteSize");
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_views_check" CHECK ("viewCount" >= 0 AND ("readAt" IS NULL OR "lastViewedAt" IS NOT NULL));
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_shape_check" CHECK (
  ("kind" = 'level') = ("levelId" IS NOT NULL)
  AND ("kind" = 'class') = ("classId" IS NOT NULL)
  AND ("kind" = 'student') = ("studentId" IS NOT NULL)
  AND ("kind" = 'guardian') = ("guardianId" IS NOT NULL)
  AND ("kind" = 'staff_member') = ("staffId" IS NOT NULL)
);
