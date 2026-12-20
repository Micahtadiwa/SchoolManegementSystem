-- Attendance module: arrival time and "last changed by" on AttendanceRecord,
-- and a per-user event key on Notification so one event never notifies twice.
-- Both tables were empty when this was written; nothing existing is changed.

ALTER TABLE "AttendanceRecord" ADD COLUMN "arrivalTime" VARCHAR(5),
ADD COLUMN "updatedById" TEXT;

-- "HH:MM" (24 h), and only for late arrivals.
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_arrivalTime_check"
  CHECK ("arrivalTime" IS NULL OR ("status" = 'late' AND "arrivalTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));

ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_updatedById_fkey" FOREIGN KEY ("schoolId", "updatedById") REFERENCES "User"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Notification" ADD COLUMN "key" VARCHAR(120);

CREATE UNIQUE INDEX "Notification_userId_key_key" ON "Notification"("userId", "key");
