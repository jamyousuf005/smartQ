-- supabase/migrations/0003_rls_policies.sql
-- Implement Row Level Security policies for Phase 1 tables

-------------------------------------------------------------------------------
-- 1. CLINICS
-------------------------------------------------------------------------------
-- Anyone can view clinics
CREATE POLICY "Anyone can view clinics" ON clinics 
  FOR SELECT USING (true);

-- Only clinic owners can insert/update/delete their clinics
CREATE POLICY "Clinic owners can insert clinics" ON clinics 
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Clinic owners can update clinics" ON clinics 
  FOR UPDATE USING (auth.uid() = owner_id);

CREATE POLICY "Clinic owners can delete clinics" ON clinics 
  FOR DELETE USING (auth.uid() = owner_id);

-------------------------------------------------------------------------------
-- 2. DOCTORS
-------------------------------------------------------------------------------
-- Anyone can view doctors
CREATE POLICY "Anyone can view doctors" ON doctors 
  FOR SELECT USING (true);

-- Only clinic owners can manage doctors in their clinics
CREATE POLICY "Clinic owners can insert doctors" ON doctors 
  FOR INSERT WITH CHECK (
    auth.uid() IN (SELECT owner_id FROM clinics WHERE id = clinic_id)
  );

CREATE POLICY "Clinic owners can update doctors" ON doctors 
  FOR UPDATE USING (
    auth.uid() IN (SELECT owner_id FROM clinics WHERE id = clinic_id)
  );

CREATE POLICY "Clinic owners can delete doctors" ON doctors 
  FOR DELETE USING (
    auth.uid() IN (SELECT owner_id FROM clinics WHERE id = clinic_id)
  );

-------------------------------------------------------------------------------
-- 3. PROFILES
-------------------------------------------------------------------------------
-- Users can view their own profile, and Clinic Owners can view their patients
CREATE POLICY "Users can view their own profile or clinic patients" ON profiles 
  FOR SELECT USING (
    id = auth.uid() OR 
    clinic_id IN (SELECT id FROM clinics WHERE owner_id = auth.uid())
  );

-- Users can update their own profile, and Clinic Owners can update their patients
CREATE POLICY "Users can update their own profile or clinic patients" ON profiles 
  FOR UPDATE USING (
    id = auth.uid() OR 
    clinic_id IN (SELECT id FROM clinics WHERE owner_id = auth.uid())
  );

-- Users can insert their own profile (often handled by DB trigger, but added for API access)
CREATE POLICY "Users can insert their own profile" ON profiles 
  FOR INSERT WITH CHECK (id = auth.uid());

-- Clinic owners can manage tokens, queues, appointments, and ratings via service role (already configured in 0002) 
-- but we don't need additional rules here since 0002 has "Anyone can view" for them.
