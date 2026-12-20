-- School branding: appearance, sign-in page, extra contacts, registration and
-- document settings on SchoolSettings, and a table for branding images.
-- Additive only: no existing data is changed.

-- CreateEnum
CREATE TYPE "SchoolAssetKind" AS ENUM ('logo', 'favicon', 'login_logo', 'login_background');

-- AlterTable
ALTER TABLE "SchoolSettings" ADD COLUMN     "appearance" JSONB,
ADD COLUMN     "contact" JSONB,
ADD COLUMN     "description" VARCHAR(1000),
ADD COLUMN     "documents" JSONB,
ADD COLUMN     "loginPage" JSONB,
ADD COLUMN     "registration" JSONB,
ADD COLUMN     "registrationNumber" VARCHAR(50);

-- CreateTable
CREATE TABLE "SchoolAsset" (
    "schoolId" TEXT NOT NULL,
    "kind" "SchoolAssetKind" NOT NULL,
    "mimeType" VARCHAR(30) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolAsset_pkey" PRIMARY KEY ("schoolId","kind")
);

-- AddForeignKey
ALTER TABLE "SchoolAsset" ADD CONSTRAINT "SchoolAsset_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
