-- Keep an active overnight shift attached to its start date after midnight.
-- This replaces the current booking procedure and preserves its existing safeguards.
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
  v_clinic_tz CONSTANT TEXT := 'Asia/Karachi';
  v_clinic_today DATE;
  v_doctor_clinic_id UUID;
  v_is_available BOOLEAN;
  v_max_tokens INTEGER;
  v_active_count INTEGER;
  v_next_token INTEGER;
  v_clinic_working_days TEXT[];
  v_doctor_working_days TEXT[];
  v_dow INTEGER;
  v_day_name TEXT;
  v_start_time TEXT;
  v_end_time TEXT;
  v_avg_duration INTEGER;
  v_advance_days INTEGER;
  v_final_estimated_time TIMESTAMPTZ;
  v_appointment_time_str TEXT;
  v_token public.tokens;
  v_patient_doctor_future_count INTEGER;
  v_patient_total_future_count INTEGER;
  v_lock_doctor_slot INT;
  v_lock_patient INT;
  v_days_of_week CONSTANT TEXT[] := ARRAY['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
BEGIN
  -- Strict caller check: Only backend service_role / db superuser can execute this procedure
  IF session_user NOT IN ('service_role', 'postgres', 'supabase_admin') AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'FORBIDDEN_CALLER';
  END IF;

  IF p_appointment_date IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'APPOINTMENT_DATE_REQUIRED';
  END IF;

  -- Compute the authoritative clinic local date
  v_clinic_today := (CURRENT_TIMESTAMP AT TIME ZONE v_clinic_tz)::date;

  IF p_status NOT IN ('waiting', 'in_progress') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_TOKEN_STATUS';
  END IF;

  IF p_patient_id IS NULL AND (p_walk_in_patient_name IS NULL OR btrim(p_walk_in_patient_name) = '') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'PATIENT_REQUIRED';
  END IF;

  -- 1. Deadlock-free ordered advisory locks
  v_lock_doctor_slot := hashtext('doctor_slot:' || p_doctor_id::text || ':' || p_appointment_date::text);

  IF p_patient_id IS NOT NULL THEN
    v_lock_patient := hashtext('patient:' || p_patient_id::text);
    IF v_lock_doctor_slot < v_lock_patient THEN
      PERFORM pg_advisory_xact_lock(v_lock_doctor_slot);
      PERFORM pg_advisory_xact_lock(v_lock_patient);
    ELSE
      PERFORM pg_advisory_xact_lock(v_lock_patient);
      PERFORM pg_advisory_xact_lock(v_lock_doctor_slot);
    END IF;
  ELSE
    PERFORM pg_advisory_xact_lock(v_lock_doctor_slot);
  END IF;

  -- 2. Fetch doctor profile
  SELECT clinic_id, is_available, max_tokens_per_day, start_time, end_time, COALESCE(avg_service_duration, 15), working_days
  INTO v_doctor_clinic_id, v_is_available, v_max_tokens, v_start_time, v_end_time, v_avg_duration, v_doctor_working_days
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

  -- 3. Fetch clinic settings
  SELECT working_days, COALESCE(advance_booking_days, 15)
  INTO v_clinic_working_days, v_advance_days
  FROM clinics
  WHERE id = p_clinic_id;

  -- Validate dynamic advance days limit
  IF p_appointment_date < v_clinic_today
    AND NOT (
      p_appointment_date = v_clinic_today - 1
      AND v_start_time IS NOT NULL
      AND v_end_time IS NOT NULL
      AND v_start_time::TIME > v_end_time::TIME
      AND (CURRENT_TIMESTAMP AT TIME ZONE v_clinic_tz)::TIME <= v_end_time::TIME
    ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'PAST_DATE_NOT_ALLOWED';
  END IF;

  IF p_appointment_date > (v_clinic_today + (v_advance_days || ' days')::interval) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'DATE_EXCEEDS_MAX_ADVANCE';
  END IF;

  -- Normalize day-of-week independent of database server OS locale
  -- EXTRACT(DOW) returns 0 for Sunday, 1 for Monday ... 6 for Saturday
  v_dow := EXTRACT(DOW FROM p_appointment_date)::INTEGER;
  v_day_name := v_days_of_week[v_dow + 1];

  -- Check clinic operating working days
  IF v_clinic_working_days IS NOT NULL AND array_length(v_clinic_working_days, 1) > 0 THEN
    IF NOT (
      v_clinic_working_days @> ARRAY[v_day_name] 
      OR v_clinic_working_days::text ILIKE '%' || v_day_name || '%'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CLINIC_CLOSED_ON_DAY';
    END IF;
  END IF;

  -- Check doctor schedule working days
  IF v_doctor_working_days IS NOT NULL AND array_length(v_doctor_working_days, 1) > 0 THEN
    IF NOT (
      v_doctor_working_days @> ARRAY[v_day_name]
      OR v_doctor_working_days::text ILIKE '%' || v_day_name || '%'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DOCTOR_NOT_WORKING_ON_DAY';
    END IF;
  END IF;

  -- 4. Check clinic closures & doctor leaves
  IF EXISTS (
    SELECT 1
    FROM clinic_leaves
    WHERE clinic_id = p_clinic_id
      AND (doctor_id IS NULL OR doctor_id = p_doctor_id)
      AND date = p_appointment_date
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DOCTOR_OR_CLINIC_ON_LEAVE';
  END IF;

  -- 5. Respect explicit pauses; reopen a stale closed row only during its active shift.
  IF EXISTS (
    SELECT 1
    FROM queues
    WHERE doctor_id = p_doctor_id
      AND date = p_appointment_date
      AND is_paused = TRUE
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QUEUE_PAUSED';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM queues
    WHERE doctor_id = p_doctor_id
      AND date = p_appointment_date
      AND is_active = FALSE
  ) THEN
    IF v_start_time IS NOT NULL AND v_end_time IS NOT NULL AND (
      (
        p_appointment_date = v_clinic_today
        AND v_start_time::TIME <= v_end_time::TIME
        AND (CURRENT_TIMESTAMP AT TIME ZONE v_clinic_tz)::TIME BETWEEN v_start_time::TIME AND v_end_time::TIME
      )
      OR (
        p_appointment_date = v_clinic_today
        AND v_start_time::TIME > v_end_time::TIME
        AND (CURRENT_TIMESTAMP AT TIME ZONE v_clinic_tz)::TIME >= v_start_time::TIME
      )
      OR (
        p_appointment_date = v_clinic_today - 1
        AND v_start_time::TIME > v_end_time::TIME
        AND (CURRENT_TIMESTAMP AT TIME ZONE v_clinic_tz)::TIME <= v_end_time::TIME
      )
    ) THEN
      UPDATE queues
      SET is_active = TRUE, updated_at = NOW()
      WHERE doctor_id = p_doctor_id
        AND date = p_appointment_date
        AND is_paused = FALSE;
    ELSE
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QUEUE_PAUSED';
    END IF;
  END IF;

  -- 6. Prevent duplicate active bookings for same patient/doctor/date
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

  -- 7. Enforce active future booking limits per patient
  IF p_patient_id IS NOT NULL THEN
    -- Limit active appointments with the SAME doctor (today or future)
    SELECT COUNT(*)
    INTO v_patient_doctor_future_count
    FROM tokens
    WHERE patient_id = p_patient_id
      AND doctor_id = p_doctor_id
      AND appointment_date >= v_clinic_today
      AND status IN ('waiting', 'in_progress');

    IF v_patient_doctor_future_count >= 1 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PATIENT_DOCTOR_LIMIT_REACHED';
    END IF;

    -- Limit total active appointments across ALL doctors (today or future)
    SELECT COUNT(*)
    INTO v_patient_total_future_count
    FROM tokens
    WHERE patient_id = p_patient_id
      AND appointment_date >= v_clinic_today
      AND status IN ('waiting', 'in_progress');

    IF v_patient_total_future_count >= 3 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PATIENT_TOTAL_LIMIT_REACHED';
    END IF;
  END IF;

  -- 8. Daily token capacity check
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

  -- 9. Slot calculation
  IF p_estimated_time IS NOT NULL THEN
    v_final_estimated_time := p_estimated_time;
  ELSE
    BEGIN
      IF v_start_time IS NOT NULL AND v_start_time ~ '^[0-2]?[0-9]:[0-5][0-9]$' THEN
        v_final_estimated_time := ((p_appointment_date::text || ' ' || v_start_time || ':00')::timestamp AT TIME ZONE v_clinic_tz)
                                  + ((v_next_token - 1) * v_avg_duration * interval '1 minute');
      ELSE
        v_final_estimated_time := NULL;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_final_estimated_time := NULL;
    END;
  END IF;

  -- 10. Insert token
  INSERT INTO public.tokens (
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

  -- 11. Extract formatted time in clinic timezone
  IF v_final_estimated_time IS NOT NULL THEN
    v_appointment_time_str := to_char(v_final_estimated_time AT TIME ZONE v_clinic_tz, 'HH24:MI:SS');
  ELSE
    v_appointment_time_str := 'TBD';
  END IF;

  -- 12. Create linked appointment record for registered patients
  IF p_patient_id IS NOT NULL THEN
    INSERT INTO public.appointments (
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
      v_appointment_time_str,
      'scheduled'
    );
  END IF;

  -- 13. Bootstrap or update queue
  INSERT INTO public.queues (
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
    UPDATE public.queues
    SET current_token_id = v_token.id,
        updated_at = NOW()
    WHERE doctor_id = p_doctor_id
      AND date = p_appointment_date;
  END IF;

  RETURN v_token;
END;
$$;

-- Security permissions
REVOKE ALL ON FUNCTION public.book_token(UUID, UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, DATE, BOOLEAN) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.book_token(UUID, UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, DATE, BOOLEAN) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_token(UUID, UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, DATE, BOOLEAN) TO service_role;
