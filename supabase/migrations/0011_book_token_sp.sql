-- Migration 0011: Atomic token booking
-- Moves token numbering, daily-cap enforcement, token insert, and queue bootstrap
-- into one database transaction so concurrent bookings cannot produce duplicate
-- tokens or bypass the daily cap.

CREATE OR REPLACE FUNCTION public.book_token(
  p_clinic_id UUID,
  p_doctor_id UUID,
  p_patient_id UUID,
  p_walk_in_patient_name TEXT,
  p_walk_in_patient_phone TEXT,
  p_status TEXT,
  p_estimated_time TIMESTAMPTZ,
  p_notes TEXT,
  p_appointment_date DATE,
  p_set_queue_current BOOLEAN DEFAULT FALSE
)
RETURNS public.tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doctor_clinic_id UUID;
  v_max_tokens INTEGER;
  v_active_count INTEGER;
  v_next_token INTEGER;
  v_token public.tokens;
BEGIN
  IF p_appointment_date IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'APPOINTMENT_DATE_REQUIRED';
  END IF;

  IF p_status NOT IN ('waiting', 'in_progress') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_TOKEN_STATUS';
  END IF;

  IF p_patient_id IS NULL AND (p_walk_in_patient_name IS NULL OR btrim(p_walk_in_patient_name) = '') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'PATIENT_REQUIRED';
  END IF;

  -- Serialize all bookings for the same doctor/date for the whole transaction.
  PERFORM pg_advisory_xact_lock(
    hashtext(p_doctor_id::text || ':' || p_appointment_date::text)
  );

  SELECT clinic_id, max_tokens_per_day
  INTO v_doctor_clinic_id, v_max_tokens
  FROM doctors
  WHERE id = p_doctor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'DOCTOR_NOT_FOUND';
  END IF;

  IF v_doctor_clinic_id <> p_clinic_id THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CLINIC_MISMATCH';
  END IF;

  -- Prevent duplicate active bookings for the same patient/doctor/date.
  IF p_patient_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM tokens
    WHERE patient_id = p_patient_id
      AND doctor_id = p_doctor_id
      AND appointment_date = p_appointment_date
      AND status IN ('waiting', 'in_progress')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALREADY_BOOKED';
  END IF;

  -- Capacity is based on active bookings, so cancellations free a slot.
  SELECT COUNT(*)
  INTO v_active_count
  FROM tokens
  WHERE doctor_id = p_doctor_id
    AND appointment_date = p_appointment_date
    AND status <> 'cancelled';

  IF v_max_tokens IS NOT NULL AND v_max_tokens > 0 AND v_active_count >= v_max_tokens THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DAILY_CAP_REACHED';
  END IF;

  SELECT COALESCE(MAX(token_number), 0) + 1
  INTO v_next_token
  FROM tokens
  WHERE doctor_id = p_doctor_id
    AND appointment_date = p_appointment_date;

  INSERT INTO tokens (
    clinic_id,
    doctor_id,
    patient_id,
    walk_in_patient_name,
    walk_in_patient_phone,
    token_number,
    status,
    estimated_time,
    notes,
    appointment_date
  )
  VALUES (
    p_clinic_id,
    p_doctor_id,
    p_patient_id,
    p_walk_in_patient_name,
    p_walk_in_patient_phone,
    v_next_token,
    p_status,
    p_estimated_time,
    p_notes,
    p_appointment_date
  )
  RETURNING * INTO v_token;

  -- Bootstrap the day's queue in the same transaction.
  INSERT INTO queues (
    clinic_id,
    doctor_id,
    is_active,
    is_paused,
    current_token_id,
    date
  )
  VALUES (
    p_clinic_id,
    p_doctor_id,
    TRUE,
    FALSE,
    CASE WHEN p_set_queue_current THEN v_token.id ELSE NULL END,
    p_appointment_date
  )
  ON CONFLICT (doctor_id, date) DO NOTHING;

  IF p_set_queue_current THEN
    UPDATE queues
    SET current_token_id = v_token.id,
        updated_at = NOW()
    WHERE doctor_id = p_doctor_id
      AND date = p_appointment_date;
  END IF;

  RETURN v_token;
END;
$$;

-- Only the backend (service role) may create tokens through this RPC.
REVOKE ALL ON FUNCTION public.book_token(
  UUID, UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, DATE, BOOLEAN
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.book_token(
  UUID, UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, DATE, BOOLEAN
) TO service_role;
