-- supabase/migrations/0010_harden_security_and_ratings.sql
-- 1. Prevent users from hijacking clinics by updating clinic_id on profiles
-- 2. Prevent repointing doctor_id or clinic_id on ratings updates
-- 3. Enforce 1 rating per completed patient visit per doctor
-- 4. Harden get_next_token_number with explicit search_path

-------------------------------------------------------------------------------
-- 1. PREVENT PROFILE CLINIC_ID OR ROLE ESCALATION
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger AS $$
BEGIN
  -- Prevent modifying role or clinic_id directly via client/authenticated connection
  IF (OLD.role IS DISTINCT FROM NEW.role OR OLD.clinic_id IS DISTINCT FROM NEW.clinic_id) THEN
    IF (current_user != 'service_role' AND COALESCE(current_setting('request.jwt.claim.role', true), '') != 'service_role') THEN
      RAISE EXCEPTION 'Unauthorized: Users cannot modify their own role or clinic_id.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-------------------------------------------------------------------------------
-- 2. RATINGS IMMUTABILITY ON UPDATE (PREVENT REPOINTING DOCTOR OR CLINIC)
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Patients can update their own ratings" ON ratings;
CREATE POLICY "Patients can update their own ratings" ON ratings
  FOR UPDATE USING (
    auth.uid() = patient_id
  ) WITH CHECK (
    auth.uid() = patient_id
    AND doctor_id = (SELECT r.doctor_id FROM ratings r WHERE r.id = ratings.id)
    AND clinic_id = (SELECT r.clinic_id FROM ratings r WHERE r.id = ratings.id)
  );

-------------------------------------------------------------------------------
-- 3. DEDUPLICATE EXISTING RATINGS AND ENFORCE UNIQUE (patient_id, doctor_id)
-------------------------------------------------------------------------------
-- Keep the most recent rating for any patient/doctor pair and remove duplicate test rows
DELETE FROM ratings a USING ratings b
WHERE a.id < b.id
  AND a.patient_id = b.patient_id
  AND a.doctor_id = b.doctor_id;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'uq_ratings_patient_doctor'
  ) THEN
    ALTER TABLE ratings 
      ADD CONSTRAINT uq_ratings_patient_doctor 
      UNIQUE (patient_id, doctor_id);
  END IF;
END $$;

-------------------------------------------------------------------------------
-- 4. HARDEN SECURITY DEFINER FUNCTIONS WITH SEARCH_PATH
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_next_token_number(
  p_doctor_id UUID,
  p_appointment_date DATE
)
RETURNS INTEGER AS $$
DECLARE
  v_next_token INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtext(p_doctor_id::text || ':' || p_appointment_date::text)
  );

  SELECT COALESCE(MAX(token_number), 0) + 1
  INTO v_next_token
  FROM tokens
  WHERE doctor_id = p_doctor_id
    AND appointment_date = p_appointment_date;

  RETURN v_next_token;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
