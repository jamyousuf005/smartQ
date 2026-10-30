-- supabase/migrations/0008_align_doctor_admin_rls.sql
-- Allow clinic admins/staff and clinic owners to insert, update, and delete doctors for their clinic
-- Resolves RLS rejections when admins/staff manage doctors

-------------------------------------------------------------------------------
-- 1. DROP RESTRICTIVE DOCTOR WRITE POLICIES
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Clinic owners can insert doctors" ON doctors;
DROP POLICY IF EXISTS "Clinic owners can update doctors" ON doctors;
DROP POLICY IF EXISTS "Clinic owners can delete doctors" ON doctors;

-------------------------------------------------------------------------------
-- 2. CREATE INCLUSIVE POLICIES (OWNER + CLINIC ADMIN)
-------------------------------------------------------------------------------
CREATE POLICY "Clinic staff and owners can insert doctors" ON doctors
  FOR INSERT WITH CHECK (
    clinic_id IN (
      SELECT id FROM clinics WHERE owner_id = auth.uid()
      UNION
      SELECT clinic_id FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clinic staff and owners can update doctors" ON doctors
  FOR UPDATE USING (
    clinic_id IN (
      SELECT id FROM clinics WHERE owner_id = auth.uid()
      UNION
      SELECT clinic_id FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  ) WITH CHECK (
    clinic_id IN (
      SELECT id FROM clinics WHERE owner_id = auth.uid()
      UNION
      SELECT clinic_id FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clinic staff and owners can delete doctors" ON doctors
  FOR DELETE USING (
    clinic_id IN (
      SELECT id FROM clinics WHERE owner_id = auth.uid()
      UNION
      SELECT clinic_id FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

