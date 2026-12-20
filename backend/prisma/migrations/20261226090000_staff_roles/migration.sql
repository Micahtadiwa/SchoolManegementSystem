-- Staff positions as sign-in roles (additive: existing accounts keep their role).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'principal';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'deputy_principal';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'clerk';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'hod';
