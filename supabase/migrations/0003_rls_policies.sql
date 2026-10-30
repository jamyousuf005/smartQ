-- supabase/migrations/0003_rls_policies.sql
-- Refine and replace earlier Phase 1 RLS policies safely
-- Uses DROP POLICY IF EXISTS so fresh and existing migrations execute cleanly without duplicate policy errors

-------------------------------------------------------------------------------
-- 1. CLINICS
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can view clinics" ON clinics;
CREATE POLICY "Anyone can view clinics" ON clinics 
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Owners can insert clinics" ON clinics;
DROP POLICY IF EXISTS "Clinic owners can insert clinics" ON clinics;
CREATE POLICY "Clinic owners can insert clinics" ON clinics 
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Owners can update clinics" ON clinics;
DROP POLICY IF EXISTS "Clinic owners can update clinics" ON clinics;
CREATE POLICY "Clinic owners can update clinics" ON clinics 
  FOR UPDATE USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Owners can delete clinics" ON clinics;
DROP POLICY IF EXISTS "Clinic owners can delete clinics" ON clinics;
CREATE POLICY "Clinic owners can delete clinics" ON clinics 
  FOR DELETE USING (auth.uid() = owner_id);

-------------------------------------------------------------------------------
-- 2. DOCTORS
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can view doctors" ON doctors;
CREATE POLICY "Anyone can view doctors" ON doctors 
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Clinic owners can insert doctors" ON doctors;
CREATE POLICY "Clinic owners can insert doctors" ON doctors 
  FOR INSERT WITH CHECK (
    auth.uid() IN (SELECT owner_id FROM clinics WHERE id = clinic_id)
  );

DROP POLICY IF EXISTS "Clinic owners can update doctors" ON doctors;
CREATE POLICY "Clinic owners can update doctors" ON doctors 
  FOR UPDATE USING (
    auth.uid() IN (SELECT owner_id FROM clinics WHERE id = clinic_id)
  );

DROP POLICY IF EXISTS "Clinic owners can delete doctors" ON doctors;
CREATE POLICY "Clinic owners can delete doctors" ON doctors 
  FOR DELETE USING (
    auth.uid() IN (SELECT owner_id FROM clinics WHERE id = clinic_id)
  );

-------------------------------------------------------------------------------
-- 3. PROFILES
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own profile" ON profiles;
DROP POLICY IF EXISTS "Users can view their own profile or clinic patients" ON profiles;
CREATE POLICY "Users can view their own profile or clinic patients" ON profiles 
  FOR SELECT USING (
    id = auth.uid() OR 
    clinic_id IN (SELECT id FROM clinics WHERE owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users can update their own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update their own profile or clinic patients" ON profiles;
CREATE POLICY "Users can update their own profile or clinic patients" ON profiles 
  FOR UPDATE USING (
    id = auth.uid() OR 
    clinic_id IN (SELECT id FROM clinics WHERE owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users can insert their own profile" ON profiles;
CREATE POLICY "Users can insert their own profile" ON profiles 
  FOR INSERT WITH CHECK (id = auth.uid());
