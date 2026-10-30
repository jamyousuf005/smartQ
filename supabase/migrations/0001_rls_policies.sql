-- Enable RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can read and update their own profile
CREATE POLICY "Users can view their own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- Admins can view all profiles using JWT claims without querying profiles table recursively
CREATE POLICY "Admins can view all profiles" ON profiles
  FOR SELECT USING (
    COALESCE((auth.jwt() -> 'user_metadata' ->> 'role'), (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
  );

-- Clinics: Anyone can read clinics, owners can update/delete
CREATE POLICY "Anyone can view clinics" ON clinics
  FOR SELECT USING (true);

CREATE POLICY "Owners can insert clinics" ON clinics
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update clinics" ON clinics
  FOR UPDATE USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete clinics" ON clinics
  FOR DELETE USING (auth.uid() = owner_id);

-- Doctors: Anyone can read doctors, clinic owners can update/delete
CREATE POLICY "Anyone can view doctors" ON doctors
  FOR SELECT USING (true);

CREATE POLICY "Clinic owners can insert doctors" ON doctors
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM clinics WHERE id = clinic_id AND owner_id = auth.uid()
    )
  );

CREATE POLICY "Clinic owners can update doctors" ON doctors
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM clinics WHERE id = clinic_id AND owner_id = auth.uid()
    )
  );

CREATE POLICY "Clinic owners can delete doctors" ON doctors
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM clinics WHERE id = clinic_id AND owner_id = auth.uid()
    )
  );
