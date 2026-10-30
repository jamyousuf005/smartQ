-- supabase/migrations/0006_secure_tokens_and_ratings_rls.sql
-- Tighten Row Level Security for tokens and ratings
-- Resolves open security hole where auth.uid() IS NOT NULL allowed any authenticated user to manage any token/rating

-------------------------------------------------------------------------------
-- 1. DROP OVERLY PERMISSIVE POLICIES
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can view tokens" ON tokens;
DROP POLICY IF EXISTS "Service role can manage tokens" ON tokens;
DROP POLICY IF EXISTS "Service role can manage ratings" ON ratings;
DROP POLICY IF EXISTS "Service role can manage queues" ON queues;
DROP POLICY IF EXISTS "Service role can manage appointments" ON appointments;

-------------------------------------------------------------------------------
-- 2. RATINGS POLICIES
-------------------------------------------------------------------------------
-- Ratings remain publicly viewable so patients can see doctor reviews and ratings
-- (Preserves "Anyone can view ratings" from migration 0002)

-- Only authenticated patients can insert a rating for themselves
CREATE POLICY "Patients can insert their own ratings" ON ratings
  FOR INSERT WITH CHECK (
    auth.uid() = patient_id
  );

-- Patients can update their own ratings
CREATE POLICY "Patients can update their own ratings" ON ratings
  FOR UPDATE USING (
    auth.uid() = patient_id
  ) WITH CHECK (
    auth.uid() = patient_id
  );

-- Patients or clinic owners can delete ratings
CREATE POLICY "Patients or clinic owners can delete ratings" ON ratings
  FOR DELETE USING (
    auth.uid() = patient_id OR
    clinic_id IN (SELECT id FROM clinics WHERE owner_id = auth.uid())
  );

-------------------------------------------------------------------------------
-- 3. TOKENS POLICIES
-------------------------------------------------------------------------------
-- Patients can view their own tokens; Clinic staff/owners can view tokens for their clinic
CREATE POLICY "Users can view their own or clinic tokens" ON tokens
  FOR SELECT USING (
    patient_id = auth.uid() OR
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

-- Patients can insert tokens for themselves; Clinic staff/owners can create tokens for their clinic (walk-ins)
CREATE POLICY "Patients and clinic staff can insert tokens" ON tokens
  FOR INSERT WITH CHECK (
    patient_id = auth.uid() OR
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

-- Patients can update/cancel their own tokens; Clinic staff/owners can update their clinic's tokens
CREATE POLICY "Patients and clinic staff can update tokens" ON tokens
  FOR UPDATE USING (
    patient_id = auth.uid() OR
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

-- Clinic staff/owners can delete tokens
CREATE POLICY "Clinic staff can delete tokens" ON tokens
  FOR DELETE USING (
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

-------------------------------------------------------------------------------
-- 4. QUEUES & APPOINTMENTS POLICIES
-------------------------------------------------------------------------------
-- Clinic staff and owners can manage queues for their clinic
CREATE POLICY "Clinic staff can manage queues" ON queues
  FOR ALL USING (
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

-- Patients can view and manage their own appointments; Clinic staff can view/manage clinic appointments
CREATE POLICY "Users can view their own appointments" ON appointments
  FOR SELECT USING (
    patient_id = auth.uid() OR
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

CREATE POLICY "Users can manage their own appointments" ON appointments
  FOR ALL USING (
    patient_id = auth.uid() OR
    clinic_id IN (
      SELECT clinic_id FROM profiles WHERE id = auth.uid()
      UNION
      SELECT id FROM clinics WHERE owner_id = auth.uid()
    )
  );

