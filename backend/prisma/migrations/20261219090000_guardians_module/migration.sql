-- Parents & Guardians module (additive only).

-- The same person (national ID) isn't entered twice in a school. NULLs are allowed.
CREATE UNIQUE INDEX "Guardian_schoolId_nationalId_key" ON "Guardian"("schoolId", "nationalId");

-- A student has at most one primary contact. Prisma can't declare partial
-- indexes, so this lives only here: keep it when writing later migrations.
CREATE UNIQUE INDEX "StudentGuardian_one_primary_per_student" ON "StudentGuardian"("studentId") WHERE "isPrimary";
