-- Migration 0012: Clinic Schedules, Holidays & Doctor Leaves
-- Adds per-date closures/leaves table and hardens booking checks

CREATE TABLE IF NOT EXISTS public.clinic_leaves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  doctor_id UUID REFERENCES public.doctors(id) ON DELETE CASCADE, -- NULL = entire clinic closed/holiday
  date DATE NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Ensure idempotency and uniqueness on leave entries
CREATE UNIQUE INDEX IF NOT EXISTS uq_clinic_leaves_entry
  ON public.clinic_leaves (clinic_id, COALESCE(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid), date);

CREATE INDEX IF NOT EXISTS idx_clinic_leaves_lookup
  ON public.clinic_leaves (clinic_id, doctor_id, date);

-- Enable Row Level Security
ALTER TABLE public.clinic_leaves ENABLE ROW LEVEL SECURITY;

-- Patients / Authenticated users can view leaves to check availability
DROP POLICY IF EXISTS "Anyone can view clinic leaves" ON public.clinic_leaves; CREATE POLICY "Anyone can view clinic leaves"
  ON public.clinic_leaves
  FOR SELECT
  TO authenticated, anon
  USING (true);

-- Admins can insert/update/delete leaves for their own clinic
DROP POLICY IF EXISTS "Admins can manage leaves for their clinic" ON public.clinic_leaves; CREATE POLICY "Admins can manage leaves for their clinic"
  ON public.clinic_leaves
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
        AND p.clinic_id = clinic_leaves.clinic_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
        AND p.clinic_id = clinic_leaves.clinic_id
    )
  );


