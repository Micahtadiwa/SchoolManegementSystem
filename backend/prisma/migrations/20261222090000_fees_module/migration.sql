-- Fees & Payments module. The fee tables had no rows when this was written, so the
-- dropped columns (FeeStructure.amountCents / feeItemId, Payment.invoiceId) held no data.

-- CreateEnum
CREATE TYPE "FeeCategory" AS ENUM ('tuition', 'registration', 'examination', 'development', 'sports', 'transport', 'boarding', 'computer', 'library', 'uniform', 'other');

-- CreateEnum
CREATE TYPE "FeeAdjustmentKind" AS ENUM ('discount', 'scholarship', 'bursary', 'waiver', 'credit');

-- CreateEnum
CREATE TYPE "FeeAdjustmentStatus" AS ENUM ('pending', 'approved', 'rejected', 'reversed');

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'pos';




-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_schoolId_feeItemId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_schoolId_studentId_invoiceId_fkey";

-- DropIndex
DROP INDEX "FeeStructure_schoolId_feeItemId_idx";

-- DropIndex
DROP INDEX "FeeStructure_termId_levelId_feeItemId_key";

-- DropIndex
DROP INDEX "Payment_schoolId_invoiceId_idx";

-- AlterTable
ALTER TABLE "FeeItem" ADD COLUMN     "category" "FeeCategory" NOT NULL DEFAULT 'other',
ADD COLUMN     "currency" CHAR(3) NOT NULL,
ADD COLUMN     "defaultAmountCents" INTEGER;

-- AlterTable
ALTER TABLE "FeeStructure" DROP COLUMN "amountCents",
DROP COLUMN "feeItemId",
ADD COLUMN     "classId" TEXT,
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "currency" CHAR(3) NOT NULL,
ADD COLUMN     "dueDate" DATE,
ADD COLUMN     "effectiveFrom" DATE,
ADD COLUMN     "effectiveTo" DATE,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "name" VARCHAR(100) NOT NULL,
ADD COLUMN     "notes" VARCHAR(500);

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "adjustmentCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cancelReason" VARCHAR(255),
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" TEXT,
ADD COLUMN     "classId" TEXT,
ADD COLUMN     "currency" CHAR(3) NOT NULL,
ADD COLUMN     "isAdditional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "issuedAt" TIMESTAMP(3),
ADD COLUMN     "issuedById" TEXT,
ADD COLUMN     "lastReminderAt" TIMESTAMP(3),
ADD COLUMN     "structureId" TEXT;

-- AlterTable
ALTER TABLE "InvoiceItem" ADD COLUMN     "isOptional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Payment" DROP COLUMN "invoiceId",
ADD COLUMN     "currency" CHAR(3) NOT NULL,
ADD COLUMN     "voidedById" TEXT,
ALTER COLUMN "paidAt" DROP DEFAULT,
ALTER COLUMN "paidAt" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "SchoolSettings" ADD COLUMN     "fees" JSONB;

-- CreateTable
CREATE TABLE "FeeStructureItem" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "structureId" TEXT NOT NULL,
    "feeItemId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "isOptional" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FeeStructureItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeAdjustment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "invoiceItemId" TEXT,
    "kind" "FeeAdjustmentKind" NOT NULL,
    "status" "FeeAdjustmentStatus" NOT NULL DEFAULT 'pending',
    "currency" CHAR(3) NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "requestedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decisionNote" VARCHAR(255),
    "reversedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reverseReason" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeStructureItem_schoolId_feeItemId_idx" ON "FeeStructureItem"("schoolId", "feeItemId");

-- CreateIndex
CREATE UNIQUE INDEX "FeeStructureItem_structureId_feeItemId_key" ON "FeeStructureItem"("structureId", "feeItemId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_schoolId_invoiceId_idx" ON "PaymentAllocation"("schoolId", "invoiceId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_schoolId_studentId_idx" ON "PaymentAllocation"("schoolId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_paymentId_invoiceId_key" ON "PaymentAllocation"("paymentId", "invoiceId");

-- CreateIndex
CREATE INDEX "FeeAdjustment_schoolId_studentId_idx" ON "FeeAdjustment"("schoolId", "studentId");

-- CreateIndex
CREATE INDEX "FeeAdjustment_schoolId_invoiceId_idx" ON "FeeAdjustment"("schoolId", "invoiceId");

-- CreateIndex
CREATE INDEX "FeeAdjustment_schoolId_status_idx" ON "FeeAdjustment"("schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FeeAdjustment_schoolId_id_key" ON "FeeAdjustment"("schoolId", "id");

-- CreateIndex
CREATE INDEX "FeeStructure_schoolId_termId_idx" ON "FeeStructure"("schoolId", "termId");

-- CreateIndex
CREATE INDEX "FeeStructure_schoolId_classId_idx" ON "FeeStructure"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "FeeStructure_levelId_idx" ON "FeeStructure"("levelId");

-- CreateIndex
CREATE UNIQUE INDEX "FeeStructure_schoolId_termId_name_key" ON "FeeStructure"("schoolId", "termId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "FeeStructure_schoolId_id_key" ON "FeeStructure"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Invoice_schoolId_studentId_idx" ON "Invoice"("schoolId", "studentId");

-- CreateIndex
CREATE INDEX "Invoice_schoolId_structureId_idx" ON "Invoice"("schoolId", "structureId");

-- CreateIndex
CREATE INDEX "Invoice_schoolId_classId_idx" ON "Invoice"("schoolId", "classId");

-- CreateIndex
CREATE INDEX "Invoice_schoolId_dueDate_idx" ON "Invoice"("schoolId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceItem_schoolId_id_key" ON "InvoiceItem"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_schoolId_id_key" ON "Payment"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_schoolId_studentId_id_key" ON "Payment"("schoolId", "studentId", "id");

-- AddForeignKey
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_schoolId_createdById_fkey" FOREIGN KEY ("schoolId", "createdById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructureItem" ADD CONSTRAINT "FeeStructureItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructureItem" ADD CONSTRAINT "FeeStructureItem_schoolId_structureId_fkey" FOREIGN KEY ("schoolId", "structureId") REFERENCES "FeeStructure"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeStructureItem" ADD CONSTRAINT "FeeStructureItem_schoolId_feeItemId_fkey" FOREIGN KEY ("schoolId", "feeItemId") REFERENCES "FeeItem"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_structureId_fkey" FOREIGN KEY ("schoolId", "structureId") REFERENCES "FeeStructure"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "SchoolClass"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_issuedById_fkey" FOREIGN KEY ("schoolId", "issuedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_cancelledById_fkey" FOREIGN KEY ("schoolId", "cancelledById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_voidedById_fkey" FOREIGN KEY ("schoolId", "voidedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_schoolId_studentId_paymentId_fkey" FOREIGN KEY ("schoolId", "studentId", "paymentId") REFERENCES "Payment"("schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_schoolId_studentId_invoiceId_fkey" FOREIGN KEY ("schoolId", "studentId", "invoiceId") REFERENCES "Invoice"("schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_studentId_invoiceId_fkey" FOREIGN KEY ("schoolId", "studentId", "invoiceId") REFERENCES "Invoice"("schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_invoiceItemId_fkey" FOREIGN KEY ("schoolId", "invoiceItemId") REFERENCES "InvoiceItem"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_requestedById_fkey" FOREIGN KEY ("schoolId", "requestedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_decidedById_fkey" FOREIGN KEY ("schoolId", "decidedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_schoolId_reversedById_fkey" FOREIGN KEY ("schoolId", "reversedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Money rules the database enforces (amounts are whole cents).
ALTER TABLE "FeeItem" ADD CONSTRAINT "FeeItem_amount_check" CHECK ("defaultAmountCents" IS NULL OR "defaultAmountCents" >= 0);
ALTER TABLE "FeeItem" ADD CONSTRAINT "FeeItem_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_target_check" CHECK ("levelId" IS NULL OR "classId" IS NULL);
ALTER TABLE "FeeStructure" ADD CONSTRAINT "FeeStructure_dates_check" CHECK ("effectiveFrom" IS NULL OR "effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");
ALTER TABLE "FeeStructureItem" ADD CONSTRAINT "FeeStructureItem_amount_check" CHECK ("amountCents" >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
-- Payments and adjustments can never take an invoice below zero (also stops racing payments).
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_balance_check" CHECK ("adjustmentCents" >= 0 AND "amountPaidCents" + "adjustmentCents" <= "totalCents");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_cancelled_check" CHECK (("status" = 'cancelled') = ("cancelledAt" IS NOT NULL));
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_due_check" CHECK ("dueDate" IS NULL OR "dueDate" >= "issueDate");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_void_check" CHECK (("voidedAt" IS NULL) = ("voidReason" IS NULL));
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_amount_check" CHECK ("amountCents" > 0);
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_amount_check" CHECK ("amountCents" > 0);
ALTER TABLE "FeeAdjustment" ADD CONSTRAINT "FeeAdjustment_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

-- One invoice per student per fee structure (cancelled and deliberate additional invoices aside).
-- Prisma can't declare partial indexes: keep these when writing migrations from a diff.
CREATE UNIQUE INDEX "Invoice_one_per_structure" ON "Invoice" ("schoolId", "studentId", "structureId") WHERE "structureId" IS NOT NULL AND "status" <> 'cancelled' AND NOT "isAdditional";
-- A transaction reference is recorded once per school while the payment stands.
CREATE UNIQUE INDEX "Payment_reference_active" ON "Payment" ("schoolId", lower("reference")) WHERE "reference" IS NOT NULL AND "voidedAt" IS NULL;
