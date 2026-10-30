-- supabase/migrations/0007_enforce_unique_token_number.sql
-- Enforce atomic uniqueness of token_number per doctor per appointment date
-- Eliminates duplicate tokens and race conditions at the database level

-- 1. Create unique constraint on tokens (doctor_id, appointment_date, token_number)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'uq_tokens_doctor_date_token_number'
  ) THEN
    ALTER TABLE tokens 
      ADD CONSTRAINT uq_tokens_doctor_date_token_number 
      UNIQUE (doctor_id, appointment_date, token_number);
  END IF;
END $$;

-- 2. Create PostgreSQL function to atomically generate the next token number with row-locking
CREATE OR REPLACE FUNCTION public.get_next_token_number(
  p_doctor_id UUID,
  p_appointment_date DATE
)
RETURNS INTEGER AS $$
DECLARE
  v_next_token INTEGER;
BEGIN
  -- Perform advisory transaction lock or lock doctor queue row to serialize token number generation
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

