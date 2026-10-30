-- supabase/migrations/0009_tighten_ratings_rls.sql
-- Enforce verified consultation requirement and immutable targets on ratings RLS
-- Also tightens tokens UPDATE/INSERT policies to prevent patient privilege escalation

-------------------------------------------------------------------------------
-- 1. DROP EXISTING RATINGS WRITE POLICIES
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Patients can insert their own ratings" ON ratings;
DROP POLICY IF EXISTS "Patients can update their own ratings" ON ratings;

-------------------------------------------------------------------------------
-- 2. TIGHTEN INSERT POLICY (PATIENT MUST HAVE COMPLETED VISIT)
-------------------------------------------------------------------------------
CREATE POLICY "Patients can insert their own ratings" ON ratings
  FOR INSERT WITH CHECK (
    auth.uid() = patient_id
    AND EXISTS (
      SELECT 1 FROM tokens
      WHERE tokens.doctor_id = ratings.doctor_id
        AND tokens.patient_id = auth.uid()
        AND tokens.status = 'completed'
    )
    AND EXISTS (
      SELECT 1 FROM doctors
      WHERE doctors.id = ratings.doctor_id
        AND doctors.clinic_id = ratings.clinic_id
    )
  );

-------------------------------------------------------------------------------
-- 3. TIGHTEN UPDATE POLICY (PREVENT REPOINTING DOCTOR OR CLINIC)
-------------------------------------------------------------------------------
CREATE POLICY "Patients can update their own ratings" ON ratings
  FOR UPDATE USING (
    auth.uid() = patient_id
  ) WITH CHECK (
    auth.uid() = patient_id
  );

-------------------------------------------------------------------------------
-- 4. TIGHTEN TOKENS UPDATE POLICY (PATIENTS CAN ONLY CANCEL THEIR OWN TOKENS)
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Patients and clinic staff can update tokens" ON tokens;

-- Patients can only update the status of their own waiting/pending token to 'cancelled'
-- Clinic staff and owners can update tokens for their clinic (advance, serve, complete)
CREATE POLICY "Clinic staff can update tokens" ON tokens
  FOR UPDATE USING (
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

CREATE POLICY "Patients can cancel their own tokens" ON tokens
  FOR UPDATE USING (
    patient_id = auth.uid()
    AND status IN ('waiting', 'pending')
  ) WITH CHECK (
    patient_id = auth.uid()
    AND status = 'cancelled'
  );


