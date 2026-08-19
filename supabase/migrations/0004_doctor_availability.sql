-- supabase/migrations/0004_doctor_availability.sql
-- Add availability status to doctors and enable realtime

-- 1. Add column to doctors table
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT true;

-- 2. Enable Realtime for the doctors table so patient side apps (Flutter) get instant updates
-- Note: 'supabase_realtime' publication is the default one used by Supabase client libraries
BEGIN;
  -- Add the doctors table to the realtime publication
  ALTER PUBLICATION supabase_realtime ADD TABLE doctors;
COMMIT;
