-- Per-user subscription billing.
--
--   * At registration the school chooses: a free trial (SubscriptionPlan.trialMonths,
--     default 1 month) that starts at approval, or paying its first month
--     straight away (verified before approval).
--   * Then monthly: every billable user (any role except parent) costs
--     newUserPriceCents (default $2.00) in their first billed month and
--     monthlyUserPriceCents (default $0.50) in every month after.
--   * SubscriptionSeat records which users are on each monthly invoice, so a
--     user added later is billed the first-month price on the next invoice.
--
-- Additive only: no data is dropped or rewritten. The fixed-price plan columns
-- (priceCents, durationMonths, registrationFeeCents, maxStudents) are kept but
-- no longer used; they get defaults so new plans don't need them.

-- AlterTable
ALTER TABLE "SubscriptionPlan"
  ADD COLUMN "newUserPriceCents" INTEGER NOT NULL DEFAULT 200,
  ADD COLUMN "monthlyUserPriceCents" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN "trialMonths" INTEGER NOT NULL DEFAULT 1,
  ALTER COLUMN "priceCents" SET DEFAULT 0,
  ALTER COLUMN "durationMonths" SET DEFAULT 1;

-- AlterTable
ALTER TABLE "SchoolSubscription"
  ADD COLUMN "isTrial" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "newUserCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "returningUserCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "newUserPriceCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "monthlyUserPriceCents" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "SubscriptionSeat" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isNew" BOOLEAN NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionSeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionSeat_schoolId_userId_idx" ON "SubscriptionSeat"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionSeat_subscriptionId_userId_key" ON "SubscriptionSeat"("subscriptionId", "userId");

-- AddForeignKey
ALTER TABLE "SubscriptionSeat" ADD CONSTRAINT "SubscriptionSeat_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionSeat" ADD CONSTRAINT "SubscriptionSeat_schoolId_subscriptionId_fkey" FOREIGN KEY ("schoolId", "subscriptionId") REFERENCES "SchoolSubscription"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionSeat" ADD CONSTRAINT "SubscriptionSeat_schoolId_userId_fkey" FOREIGN KEY ("schoolId", "userId") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Data rules Prisma cannot express.
-- ---------------------------------------------------------------------------
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_user_prices_check" CHECK ("newUserPriceCents" >= 0 AND "monthlyUserPriceCents" >= 0);
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_trial_check" CHECK ("trialMonths" BETWEEN 0 AND 12);

ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_seats_check" CHECK (
  "newUserCount" >= 0 AND "returningUserCount" >= 0 AND "newUserPriceCents" >= 0 AND "monthlyUserPriceCents" >= 0
);
-- The free trial costs nothing.
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_trial_free" CHECK (NOT "isTrial" OR "amountCents" = 0);

ALTER TABLE "SubscriptionSeat" ADD CONSTRAINT "SubscriptionSeat_price_check" CHECK ("priceCents" >= 0);
