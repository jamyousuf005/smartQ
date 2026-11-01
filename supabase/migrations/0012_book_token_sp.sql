-- Migration 0014: Scheduled appointment slot calculations and appointments table sync
-- Ensures every booked token links to an appointment record with a precise slot time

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
  v_is_available BOOLEAN;
  v_max_tokens INTEGER;
  v_active_count INTEGER;
  v_next_token INTEGER;
  v_clinic_working_days TEXT[];
  v_day_name TEXT;
  v_start_time TEXT;
  v_avg_duration INTEGER;
  v_final_estimated_time TIMESTAMPTZ;
  v_appointment_time_str TEXT;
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

  SELECT clinic_id, is_available, max_tokens_per_day, start_time, COALESCE(avg_service_duration, 15)
  INTO v_doctor_clinic_id, v_is_available, v_max_tokens, v_start_time, v_avg_duration
  FROM doctors
  WHERE id = p_doctor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'DOCTOR_NOT_FOUND';
  END IF;

  IF v_doctor_clinic_id <> p_clinic_id THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CLINIC_MISMATCH';
  END IF;

  IF v_is_available = FALSE THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DOCTOR_UNAVAILABLE';
  END IF;

  -- 1. Check clinic operating working days
  SELECT working_days
  INTO v_clinic_working_days
  FROM clinics
  WHERE id = p_clinic_id;

  v_day_name := to_char(p_appointment_date, 'Dy'); -- 'Sun', 'Mon', etc.

  IF v_clinic_working_days IS NOT NULL AND array_length(v_clinic_working_days, 1) > 0 THEN
    IF NOT (v_clinic_working_days @> ARRAY[v_day_name]) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CLINIC_CLOSED_ON_DAY';
    END IF;
  END IF;

  -- 2. Check clinic closures & doctor leaves
  IF EXISTS (
    SELECT 1
    FROM clinic_leaves
    WHERE clinic_id = p_clinic_id
      AND (doctor_id IS NULL OR doctor_id = p_doctor_id)
      AND date = p_appointment_date
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DOCTOR_OR_CLINIC_ON_LEAVE';
  END IF;

  -- 3. Enforce queue paused / closed state for this date if queue row exists
  IF EXISTS (
    SELECT 1
    FROM queues
    WHERE doctor_id = p_doctor_id
      AND date = p_appointment_date
      AND (is_paused = TRUE OR is_active = FALSE)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QUEUE_PAUSED';
  END IF;

  -- 4. Prevent duplicate active bookings for the same patient/doctor/date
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

  -- 5. Capacity is based on active bookings, so cancellations free a slot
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

  -- 6. Slot calculation: if p_estimated_time provided, use it; otherwise compute slot offset
  IF p_estimated_time IS NOT NULL THEN
    v_final_estimated_time := p_estimated_time;
  ELSE
    -- Default slot computation: start_time + (token - 1) * avg_duration
    BEGIN
      v_final_estimated_time := (p_appointment_date::text || ' ' || COALESCE(NULLIF(v_start_time, ''), '09:00')::time)::timestamptz
                                + ((v_next_token - 1) * v_avg_duration || ' minutes')::interval;
    EXCEPTION WHEN OTHERS THEN
      v_final_estimated_time := (p_appointment_date::text || ' 09:00:00')::timestamptz;
    END;
  END IF;

  v_appointment_time_str := to_char(v_final_estimated_time, 'HH12:MI AM');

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
    v_final_estimated_time,
    p_notes,
    p_appointment_date
  )
  RETURNING * INTO v_token;

  -- 7. Sync with appointments table (if booked for a registered patient)
  IF p_patient_id IS NOT NULL THEN
    INSERT INTO appointments (
      clinic_id,
      doctor_id,
      patient_id,
      token_id,
      appointment_date,
      appointment_time,
      status
    )
    VALUES (
      p_clinic_id,
      p_doctor_id,
      p_patient_id,
      v_token.id,
      p_appointment_date,
      COALESCE(v_appointment_time_str, 'TBD'),
      'scheduled'
    );
  END IF;

  -- 8. Bootstrap the day's queue in the same transaction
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


