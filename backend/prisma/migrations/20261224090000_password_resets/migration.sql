-- Password Reset Management: history of admin password resets (never the passwords). Additive only.

-- CreateEnum
CREATE TYPE "PasswordResetMethod" AS ENUM ('generated', 'typed', 'surname');

-- CreateTable
CREATE TABLE "PasswordReset" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resetById" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "method" "PasswordResetMethod" NOT NULL,
    "source" VARCHAR(30) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "supersededAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PasswordReset_schoolId_createdAt_idx" ON "PasswordReset"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "PasswordReset_schoolId_userId_idx" ON "PasswordReset"("schoolId", "userId");

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_schoolId_resetById_fkey" FOREIGN KEY ("schoolId", "resetById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

