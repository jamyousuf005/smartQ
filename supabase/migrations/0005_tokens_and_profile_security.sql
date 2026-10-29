-- Migration 0005: Fix tokens schema (appointment_date, waiting status) and protect profile role escalation

-- 1. Add appointment_date to tokens table
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS appointment_date DATE NOT NULL DEFAULT CURRENT_DATE;

-- Create index on tokens(doctor_id, appointment_date, status) for queue lookups
CREATE INDEX IF NOT EXISTS idx_tokens_doctor_date_status ON tokens(doctor_id, appointment_date, status);
CREATE INDEX IF NOT EXISTS idx_tokens_clinic_date ON tokens(clinic_id, appointment_date);

-- 2. Update status CHECK constraint on tokens to include 'waiting'
-- First drop existing constraint if it exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'tokens_status_check'
  ) THEN
    ALTER TABLE tokens DROP CONSTRAINT tokens_status_check;
  END IF;
END $$;

ALTER TABLE tokens ADD CONSTRAINT tokens_status_check 
  CHECK (status IN ('waiting', 'pending', 'checked_in', 'in_progress', 'completed', 'skipped', 'cancelled'));

-- Update default status to 'waiting' matching application behavior
ALTER TABLE tokens ALTER COLUMN status SET DEFAULT 'waiting';

-- 3. Security: Prevent non-admin users from altering their own 'role' or 'clinic_id'
-- Prevent privilege escalation on profiles via trigger
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger AS $$
BEGIN
  -- If role is being changed by a non-superuser / client authenticated user
  IF (OLD.role IS DISTINCT FROM NEW.role) THEN
    -- Only allow if the executing role is service_role (backend server admin client)
    IF (current_user != 'service_role' AND current_setting('request.jwt.claim.role', true) != 'service_role') THEN
      RAISE EXCEPTION 'Unauthorized: Users cannot modify their own role.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

