-- Results module: results workflow on exams, exempt / updatedBy on marks, pass flag on grade bands,
-- frozen lines on report cards. Additive only (score and remark are widened).

-- CreateEnum
CREATE TYPE "ExamResultsStatus" AS ENUM ('draft', 'open', 'completed', 'published');

-- AlterTable
ALTER TABLE "Exam" ADD COLUMN     "resultsPublishedById" TEXT,
ADD COLUMN     "resultsReopenReason" VARCHAR(500),
ADD COLUMN     "resultsReopenedAt" TIMESTAMP(3),
ADD COLUMN     "resultsReopenedById" TEXT,
ADD COLUMN     "resultsStatus" "ExamResultsStatus" NOT NULL DEFAULT 'draft';

-- AlterTable
ALTER TABLE "GradeBand" ADD COLUMN     "isPass" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "remark" SET DATA TYPE VARCHAR(100);

-- AlterTable
ALTER TABLE "Mark" ADD COLUMN     "isExempt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedById" TEXT,
ALTER COLUMN "score" SET DATA TYPE DECIMAL(6,2);

-- AlterTable
ALTER TABLE "ReportCard" ADD COLUMN     "examId" TEXT,
ADD COLUMN     "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "generatedById" TEXT,
ADD COLUMN     "isComplete" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lines" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "missing" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "publishedById" TEXT;

-- CreateIndex
CREATE INDEX "Exam_schoolId_resultsStatus_idx" ON "Exam"("schoolId", "resultsStatus");

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_schoolId_resultsPublishedById_fkey" FOREIGN KEY ("schoolId", "resultsPublishedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_schoolId_resultsReopenedById_fkey" FOREIGN KEY ("schoolId", "resultsReopenedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_schoolId_updatedById_fkey" FOREIGN KEY ("schoolId", "updatedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_examId_fkey" FOREIGN KEY ("schoolId", "examId") REFERENCES "Exam"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_generatedById_fkey" FOREIGN KEY ("schoolId", "generatedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_publishedById_fkey" FOREIGN KEY ("schoolId", "publishedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A mark is a score, an absence or an exemption, never two of them.
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_state_check" CHECK (
  NOT ("isAbsent" AND "isExempt") AND ("score" IS NULL OR (NOT "isAbsent" AND NOT "isExempt"))
);
-- Published results carry who published them; isPublished follows resultsStatus.
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_results_published_check" CHECK ("isPublished" = ("resultsStatus" = 'published'));
