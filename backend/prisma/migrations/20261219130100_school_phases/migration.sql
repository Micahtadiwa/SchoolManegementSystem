-- ECD A and ECD B come before Grade 1 (sortOrder 1); existing levels are not changed.
INSERT INTO "ClassLevel" ("name", "phase", "sortOrder") VALUES
  ('ECD A', 'ecd', -1),
  ('ECD B', 'ecd', 0);

-- The sections each school runs. Schools that already exist keep what they had
-- (primary + secondary); new schools start with every section.
ALTER TABLE "SchoolSettings" ADD COLUMN "phases" "SchoolPhase"[] NOT NULL DEFAULT ARRAY['primary', 'secondary']::"SchoolPhase"[];
ALTER TABLE "SchoolSettings" ALTER COLUMN "phases" SET DEFAULT ARRAY['ecd', 'primary', 'secondary']::"SchoolPhase"[];
ALTER TABLE "SchoolSettings" ADD CONSTRAINT "SchoolSettings_phases_check" CHECK (cardinality("phases") >= 1);
