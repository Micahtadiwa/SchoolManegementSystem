-- Notices can go to every account with one role, or to one chosen account.
-- Additive: existing targets are unchanged. The shape CHECK compares "kind" as
-- text so it doesn't use the new enum values in the same transaction.
ALTER TYPE "NoticeTargetKind" ADD VALUE IF NOT EXISTS 'role';
ALTER TYPE "NoticeTargetKind" ADD VALUE IF NOT EXISTS 'user';

ALTER TABLE "NoticeTarget" ADD COLUMN "userId" TEXT,
ADD COLUMN "userRole" "Role";

CREATE INDEX "NoticeTarget_schoolId_userId_idx" ON "NoticeTarget"("schoolId", "userId");

ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NoticeTarget" DROP CONSTRAINT "NoticeTarget_shape_check";
ALTER TABLE "NoticeTarget" ADD CONSTRAINT "NoticeTarget_shape_check" CHECK (
  ("kind"::text = 'level') = ("levelId" IS NOT NULL)
  AND ("kind"::text = 'class') = ("classId" IS NOT NULL)
  AND ("kind"::text = 'student') = ("studentId" IS NOT NULL)
  AND ("kind"::text = 'guardian') = ("guardianId" IS NOT NULL)
  AND ("kind"::text = 'staff_member') = ("staffId" IS NOT NULL)
  AND ("kind"::text = 'role') = ("userRole" IS NOT NULL)
  AND ("kind"::text = 'user') = ("userId" IS NOT NULL)
);
