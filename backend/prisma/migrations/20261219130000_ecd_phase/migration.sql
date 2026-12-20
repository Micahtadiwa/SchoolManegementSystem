-- ECD (early childhood development) section. Its own migration: Postgres
-- can't use a new enum value in the migration that adds it.
ALTER TYPE "SchoolPhase" ADD VALUE IF NOT EXISTS 'ecd' BEFORE 'primary';
