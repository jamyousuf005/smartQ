-- Additive payment module. Existing book_token remains the sole token allocator.
BEGIN;

ALTER TABLE public.clinics ADD COLUMN IF NOT EXISTS online_payment_required boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.slot_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.profiles(id),
  clinic_id uuid NOT NULL REFERENCES public.clinics(id),
  doctor_id uuid NOT NULL REFERENCES public.doctors(id),
  appointment_date date NOT NULL,
  slot_time text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','consumed','expired','cancelled')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS slot_holds_one_active_per_patient ON public.slot_holds(patient_id,doctor_id,appointment_date) WHERE status='active';
CREATE UNIQUE INDEX IF NOT EXISTS slot_holds_one_active_per_slot ON public.slot_holds(doctor_id,appointment_date,slot_time) WHERE status='active';
CREATE INDEX IF NOT EXISTS slot_holds_doctor_date ON public.slot_holds(doctor_id,appointment_date,status);
CREATE INDEX IF NOT EXISTS slot_holds_expiry ON public.slot_holds(expires_at) WHERE status='active';
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id uuid UNIQUE REFERENCES public.slot_holds(id),
  appointment_id uuid REFERENCES public.appointments(id),
  token_id uuid REFERENCES public.tokens(id),
  patient_id uuid REFERENCES public.profiles(id),
  clinic_id uuid REFERENCES public.clinics(id),
  doctor_id uuid REFERENCES public.doctors(id),
  amount_pkr integer NOT NULL CHECK (amount_pkr>0),
  currency text NOT NULL DEFAULT 'PKR',
  provider text NOT NULL DEFAULT 'safepay' CHECK (provider IN ('safepay','cash_desk')),
  tracker text UNIQUE,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed','expired','needs_attention')),
  resolution text CHECK (resolution IN ('rebooked','manual_refund_notified')),
  resolved_at timestamptz,
  failure_reason text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_tracker ON public.payments(tracker);
CREATE INDEX IF NOT EXISTS payments_clinic_status ON public.payments(clinic_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS payments_needs_attention ON public.payments(clinic_id,created_at) WHERE status='needs_attention' AND resolution IS NULL;
ALTER TABLE public.slot_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.slot_holds, public.payments FROM anon, authenticated;
GRANT ALL ON public.slot_holds, public.payments TO service_role;

-- Identical advisory lock ordering to 0016/book_token, followed by the queue row lock.
CREATE FUNCTION public.payment_lock(p_doctor uuid,p_date date,p_patient uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d integer := hashtext('doctor_slot:'||p_doctor::text||':'||p_date::text);
        p integer := hashtext('patient:'||p_patient::text);
BEGIN
  IF p_patient IS NULL THEN PERFORM pg_advisory_xact_lock(d);
  ELSE
    PERFORM pg_advisory_xact_lock(least(d,p));
    PERFORM pg_advisory_xact_lock(greatest(d,p));
  END IF;
  PERFORM 1 FROM public.queues WHERE doctor_id=p_doctor AND date=p_date FOR UPDATE;
END $$;

CREATE FUNCTION public.payment_expire_scope(p_doctor uuid,p_date date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE payments p SET status='expired',updated_at=now()
  FROM slot_holds h WHERE p.hold_id=h.id AND p.status='created'
    AND h.doctor_id=p_doctor AND h.appointment_date=p_date
    AND (h.status='expired' OR (h.status='active' AND h.expires_at<=now()));
  UPDATE slot_holds SET status='expired',updated_at=now()
    WHERE doctor_id=p_doctor AND appointment_date=p_date AND status='active' AND expires_at<=now();
END $$;

-- slots use appointments.appointment_time (HH24:MI:SS); never expose a hold owner.
CREATE FUNCTION public.payment_slots(p_doctor uuid,p_date date)
RETURNS TABLE(slot_time text,slot_at timestamptz,status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d doctors; c clinics; start_at timestamptz; end_at timestamptz; day_name text; closed boolean; capacity_used integer;
BEGIN
  SELECT * INTO d FROM doctors WHERE id=p_doctor;
  IF NOT FOUND THEN RAISE EXCEPTION 'DOCTOR_NOT_FOUND'; END IF;
  SELECT * INTO c FROM clinics WHERE id=d.clinic_id;
  day_name := (ARRAY['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])[extract(dow FROM p_date)::integer+1];
  IF d.avg_service_duration<=0 OR d.max_tokens_per_day<=0 OR d.start_time IS NULL OR d.end_time IS NULL THEN
    RAISE EXCEPTION 'INVALID_SCHEDULE';
  END IF;
  start_at := (p_date+d.start_time::time) AT TIME ZONE 'Asia/Karachi';
  end_at := (p_date+d.end_time::time) AT TIME ZONE 'Asia/Karachi';
  IF end_at<=start_at THEN end_at:=end_at+interval '1 day'; END IF;
  SELECT count(*) INTO capacity_used FROM tokens t WHERE t.doctor_id=p_doctor AND t.appointment_date=p_date AND t.status<>'cancelled';
  capacity_used:=capacity_used+(SELECT count(*) FROM appointments a WHERE a.doctor_id=p_doctor AND a.appointment_date=p_date AND a.status<>'cancelled' AND a.token_id IS NULL)
    +(SELECT count(*) FROM slot_holds h WHERE h.doctor_id=p_doctor AND h.appointment_date=p_date AND h.status='active' AND h.expires_at>now());
  closed := d.is_available=false
    OR (coalesce(array_length(d.working_days,1),0)>0 AND NOT d.working_days::text ILIKE '%'||day_name||'%')
    OR (coalesce(array_length(c.working_days,1),0)>0 AND NOT c.working_days::text ILIKE '%'||day_name||'%')
    OR p_date>((now() AT TIME ZONE 'Asia/Karachi')::date+coalesce(c.advance_booking_days,15))
    OR EXISTS(SELECT 1 FROM clinic_leaves l WHERE l.clinic_id=d.clinic_id AND (l.doctor_id IS NULL OR l.doctor_id=d.id) AND l.date=p_date)
    OR EXISTS(SELECT 1 FROM queues q WHERE q.doctor_id=d.id AND q.date=p_date AND (q.is_paused OR NOT q.is_active));
  RETURN QUERY
  WITH slots AS (
    SELECT start_at+k*d.avg_service_duration*interval '1 minute' AS at
    FROM generate_series(0,d.max_tokens_per_day-1) k
  )
  SELECT to_char(s.at AT TIME ZONE 'Asia/Karachi','HH24:MI:SS'),s.at,
    CASE
      WHEN EXISTS(SELECT 1 FROM appointments a WHERE a.doctor_id=p_doctor AND a.appointment_date=p_date
        AND a.status<>'cancelled' AND a.appointment_time=to_char(s.at AT TIME ZONE 'Asia/Karachi','HH24:MI:SS'))
        OR EXISTS(SELECT 1 FROM tokens t WHERE t.doctor_id=p_doctor AND t.appointment_date=p_date AND t.status<>'cancelled'
          AND t.estimated_time>=s.at AND t.estimated_time<s.at+d.avg_service_duration*interval '1 minute') THEN 'booked'
      WHEN EXISTS(SELECT 1 FROM slot_holds h WHERE h.doctor_id=p_doctor AND h.appointment_date=p_date
        AND h.slot_time=to_char(s.at AT TIME ZONE 'Asia/Karachi','HH24:MI:SS') AND h.status='active' AND h.expires_at>now()) THEN 'held'
      WHEN capacity_used>=d.max_tokens_per_day THEN 'booked'
      WHEN s.at<=now() OR s.at>=end_at OR closed THEN 'past'
      ELSE 'available'
    END
  FROM slots s ORDER BY s.at;
END $$;

CREATE FUNCTION public.payment_create_hold(p_patient uuid,p_doctor uuid,p_date date,p_slot text,p_minutes integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d doctors; h slot_holds; p payments; s record; n integer;
BEGIN
  PERFORM payment_lock(p_doctor,p_date,p_patient);
  PERFORM payment_expire_scope(p_doctor,p_date);
  SELECT * INTO d FROM doctors WHERE id=p_doctor;
  IF NOT FOUND THEN RETURN jsonb_build_object('errorCode','DOCTOR_NOT_FOUND'); END IF;
  IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_patient AND role='patient') THEN RETURN jsonb_build_object('errorCode','FORBIDDEN'); END IF;
  IF NOT EXISTS(SELECT 1 FROM clinics WHERE id=d.clinic_id AND online_payment_required) THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_REQUIRED'); END IF;
  SELECT * INTO h FROM slot_holds WHERE patient_id=p_patient AND doctor_id=p_doctor AND appointment_date=p_date AND status='active' AND expires_at>now();
  IF FOUND THEN
    SELECT * INTO p FROM payments WHERE hold_id=h.id;
    RETURN jsonb_build_object('errorCode','HOLD_EXISTS','holdId',h.id,'tracker',p.tracker,'expiresAt',h.expires_at);
  END IF;
  SELECT count(*) INTO n FROM tokens WHERE doctor_id=p_doctor AND appointment_date=p_date AND status<>'cancelled';
  n:=n+(SELECT count(*) FROM appointments WHERE doctor_id=p_doctor AND appointment_date=p_date AND status<>'cancelled' AND token_id IS NULL)
      +(SELECT count(*) FROM slot_holds WHERE doctor_id=p_doctor AND appointment_date=p_date AND status='active' AND expires_at>now());
  IF n>=d.max_tokens_per_day THEN RETURN jsonb_build_object('errorCode','QUEUE_FULL'); END IF;
  IF EXISTS(SELECT 1 FROM tokens WHERE patient_id=p_patient AND doctor_id=p_doctor AND appointment_date>=(now() AT TIME ZONE 'Asia/Karachi')::date AND status IN ('waiting','in_progress'))
    OR EXISTS(SELECT 1 FROM slot_holds WHERE patient_id=p_patient AND doctor_id=p_doctor AND appointment_date>=(now() AT TIME ZONE 'Asia/Karachi')::date AND status='active' AND expires_at>now()) THEN
    RETURN jsonb_build_object('errorCode','PATIENT_DOCTOR_LIMIT_REACHED');
  END IF;
  IF (SELECT count(*) FROM tokens WHERE patient_id=p_patient AND appointment_date>=(now() AT TIME ZONE 'Asia/Karachi')::date AND status IN ('waiting','in_progress'))
    +(SELECT count(*) FROM slot_holds WHERE patient_id=p_patient AND status='active' AND expires_at>now())>=3 THEN
    RETURN jsonb_build_object('errorCode','PATIENT_TOTAL_LIMIT_REACHED');
  END IF;
  SELECT * INTO s FROM payment_slots(p_doctor,p_date) WHERE slot_time=p_slot;
  IF NOT FOUND THEN RETURN jsonb_build_object('errorCode','INVALID_SLOT'); END IF;
  IF s.status IN ('booked','held') THEN RETURN jsonb_build_object('errorCode','SLOT_TAKEN'); END IF;
  IF s.status<>'available' THEN RETURN jsonb_build_object('errorCode','SLOT_UNAVAILABLE'); END IF;
  IF d.consultation_fee<=0 THEN RETURN jsonb_build_object('errorCode','INVALID_FEE'); END IF;
  INSERT INTO queues(clinic_id,doctor_id,date) VALUES(d.clinic_id,d.id,p_date) ON CONFLICT(doctor_id,date) DO NOTHING;
  PERFORM 1 FROM queues WHERE doctor_id=d.id AND date=p_date FOR UPDATE;
  INSERT INTO slot_holds(patient_id,clinic_id,doctor_id,appointment_date,slot_time,expires_at)
    VALUES(p_patient,d.clinic_id,d.id,p_date,p_slot,now()+make_interval(mins=>greatest(1,coalesce(p_minutes,5)))) RETURNING * INTO h;
  INSERT INTO payments(hold_id,patient_id,clinic_id,doctor_id,amount_pkr)
    VALUES(h.id,p_patient,d.clinic_id,d.id,d.consultation_fee) RETURNING * INTO p;
  RETURN jsonb_build_object('holdId',h.id,'paymentId',p.id,'expiresAt',h.expires_at,'amountPkr',p.amount_pkr,'date',p_date,'slotTime',h.slot_time);
END $$;

-- An additive guard closes bypasses through existing booking routes, while leaving
-- clinics with payment disabled and no active holds on their existing path.
CREATE FUNCTION public.payment_token_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d doctors; n integer; hold_id text := current_setting('clinicq.payment_hold',true);
BEGIN
  IF NOT EXISTS(SELECT 1 FROM clinics WHERE id=NEW.clinic_id AND online_payment_required)
    AND NOT EXISTS(SELECT 1 FROM slot_holds WHERE doctor_id=NEW.doctor_id AND appointment_date=NEW.appointment_date AND status='active' AND expires_at>now()) THEN RETURN NEW; END IF;
  PERFORM payment_lock(NEW.doctor_id,NEW.appointment_date,NEW.patient_id);
  IF NEW.patient_id IS NOT NULL AND EXISTS(SELECT 1 FROM clinics WHERE id=NEW.clinic_id AND online_payment_required)
    AND NOT EXISTS(SELECT 1 FROM slot_holds h WHERE h.id::text=hold_id AND h.patient_id=NEW.patient_id AND h.doctor_id=NEW.doctor_id AND h.appointment_date=NEW.appointment_date AND h.status='consumed') THEN
    RAISE EXCEPTION 'PAYMENT_REQUIRED';
  END IF;
  SELECT * INTO d FROM doctors WHERE id=NEW.doctor_id;
  SELECT count(*) INTO n FROM tokens WHERE doctor_id=NEW.doctor_id AND appointment_date=NEW.appointment_date AND status<>'cancelled';
  n:=n+(SELECT count(*) FROM appointments WHERE doctor_id=NEW.doctor_id AND appointment_date=NEW.appointment_date AND status<>'cancelled' AND token_id IS NULL)
      +(SELECT count(*) FROM slot_holds WHERE doctor_id=NEW.doctor_id AND appointment_date=NEW.appointment_date AND status='active' AND expires_at>now());
  IF n>=d.max_tokens_per_day THEN RAISE EXCEPTION 'DAILY_CAP_REACHED'; END IF;
  IF EXISTS(SELECT 1 FROM slot_holds h CROSS JOIN LATERAL (
      SELECT ((h.appointment_date+h.slot_time::time) AT TIME ZONE 'Asia/Karachi')
        +CASE WHEN h.slot_time::time<d.start_time::time THEN interval '1 day' ELSE interval '0' END AS at
    ) s WHERE h.doctor_id=NEW.doctor_id AND h.appointment_date=NEW.appointment_date AND h.status='active' AND h.expires_at>now()
    AND NEW.estimated_time>=s.at AND NEW.estimated_time<s.at+d.avg_service_duration*interval '1 minute') THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_token_reservations BEFORE INSERT ON public.tokens FOR EACH ROW EXECUTE FUNCTION public.payment_token_guard();

-- Only the verified webhook calls this with p_rebook=false. The admin resolution
-- calls with true and an authorized clinic; both reuse book_token atomically.
CREATE FUNCTION public.payment_confirm(p_tracker text DEFAULT NULL,p_payment uuid DEFAULT NULL,p_clinic uuid DEFAULT NULL,p_rebook boolean DEFAULT false,p_problem text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments; h slot_holds; s record; t tokens; a uuid; reason text;
BEGIN
  SELECT * INTO p FROM payments WHERE (p_tracker IS NOT NULL AND tracker=p_tracker) OR (p_payment IS NOT NULL AND id=p_payment);
  IF NOT FOUND THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_FOUND'); END IF;
  IF p_rebook AND p.clinic_id IS DISTINCT FROM p_clinic THEN RETURN jsonb_build_object('errorCode','FORBIDDEN'); END IF;
  PERFORM payment_lock(p.doctor_id,(SELECT appointment_date FROM slot_holds WHERE id=p.hold_id),p.patient_id);
  SELECT * INTO p FROM payments WHERE id=p.id FOR UPDATE;
  SELECT * INTO h FROM slot_holds WHERE id=p.hold_id FOR UPDATE;
  IF p.status='paid' OR p.resolution IS NOT NULL OR (p.status='needs_attention' AND NOT p_rebook) THEN
    RETURN jsonb_build_object('duplicate',true,'payment',to_jsonb(p));
  END IF;
  IF p_rebook AND p.status<>'needs_attention' THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_ACTIONABLE'); END IF;
  IF p_problem IS NOT NULL THEN
    UPDATE payments SET status='needs_attention',paid_at=coalesce(paid_at,now()),failure_reason=p_problem,updated_at=now() WHERE id=p.id RETURNING * INTO p;
    UPDATE slot_holds SET status='expired',updated_at=now() WHERE id=h.id AND status='active';
    RETURN jsonb_build_object('payment',to_jsonb(p));
  END IF;
  BEGIN
    -- A consumed hold removes its capacity unit before book_token counts tokens.
    UPDATE slot_holds SET status='consumed',updated_at=now() WHERE id=h.id;
    SELECT * INTO s FROM payment_slots(p.doctor_id,h.appointment_date)
      WHERE status='available' AND (p_rebook OR slot_time=h.slot_time)
      ORDER BY CASE WHEN slot_time=h.slot_time THEN 0 ELSE 1 END,
        abs(extract(epoch FROM (slot_time::time-h.slot_time::time))) LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'SLOT_UNAVAILABLE'; END IF;
    PERFORM set_config('clinicq.payment_hold',h.id::text,true);
    t:=book_token(p.clinic_id,p.doctor_id,p.patient_id,NULL,NULL,'waiting',s.slot_at,NULL,h.appointment_date,false);
    SELECT id INTO a FROM appointments WHERE token_id=t.id;
    IF a IS NULL THEN RAISE EXCEPTION 'APPOINTMENT_MISSING'; END IF;
    UPDATE slot_holds SET slot_time=s.slot_time,updated_at=now() WHERE id=h.id;
    UPDATE payments SET status='paid',token_id=t.id,appointment_id=a,paid_at=coalesce(paid_at,now()),failure_reason=NULL,
      resolution=CASE WHEN p_rebook THEN 'rebooked' ELSE resolution END,
      resolved_at=CASE WHEN p_rebook THEN now() ELSE resolved_at END,updated_at=now() WHERE id=p.id RETURNING * INTO p;
    RETURN jsonb_build_object('payment',to_jsonb(p),'token',to_jsonb(t),'appointmentId',a);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS reason=MESSAGE_TEXT;
    IF p_rebook THEN RETURN jsonb_build_object('errorCode','QUEUE_UNAVAILABLE','reason',reason); END IF;
    UPDATE payments SET status='needs_attention',paid_at=coalesce(paid_at,now()),failure_reason=reason,updated_at=now() WHERE id=p.id RETURNING * INTO p;
    UPDATE slot_holds SET status='expired',updated_at=now() WHERE id=h.id AND status='active';
    RETURN jsonb_build_object('payment',to_jsonb(p));
  END;
END $$;

CREATE FUNCTION public.payment_fail(p_tracker text,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments; h slot_holds;
BEGIN
  SELECT * INTO p FROM payments WHERE tracker=p_tracker;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO h FROM slot_holds WHERE id=p.hold_id;
  PERFORM payment_lock(p.doctor_id,h.appointment_date,p.patient_id);
  UPDATE payments SET status='failed',failure_reason=p_reason,updated_at=now()
    WHERE id=p.id AND status IN ('created','expired','failed') AND resolution IS NULL;
  IF FOUND THEN UPDATE slot_holds SET status='expired',updated_at=now() WHERE id=h.id AND status='active'; END IF;
END $$;

CREATE FUNCTION public.payment_expire_holds() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h record;
BEGIN
  FOR h IN SELECT DISTINCT doctor_id,appointment_date FROM slot_holds WHERE status='active' AND expires_at<=now() LOOP
    PERFORM payment_lock(h.doctor_id,h.appointment_date,NULL);
    PERFORM payment_expire_scope(h.doctor_id,h.appointment_date);
  END LOOP;
END $$;

CREATE FUNCTION public.payment_walk_in(
  p_clinic_id uuid,p_doctor_id uuid,p_patient_id uuid,p_walk_in_patient_name text,p_walk_in_patient_phone text,
  p_status text,p_estimated_time timestamptz,p_notes text,p_appointment_date date,p_set_queue_current boolean DEFAULT false
) RETURNS public.tokens LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t tokens; fee integer;
BEGIN
  IF p_patient_id IS NOT NULL THEN RAISE EXCEPTION 'WALK_IN_ONLY'; END IF;
  SELECT consultation_fee INTO fee FROM doctors WHERE id=p_doctor_id AND clinic_id=p_clinic_id;
  IF fee IS NULL OR fee<=0 THEN RAISE EXCEPTION 'INVALID_FEE'; END IF;
  t:=book_token(p_clinic_id,p_doctor_id,NULL,p_walk_in_patient_name,p_walk_in_patient_phone,p_status,p_estimated_time,p_notes,p_appointment_date,p_set_queue_current);
  INSERT INTO payments(token_id,clinic_id,doctor_id,amount_pkr,provider,status,paid_at)
    VALUES(t.id,p_clinic_id,p_doctor_id,fee,'cash_desk','paid',now());
  RETURN t;
END $$;

-- Service-only RPCs; no client can invoke payment state transitions.
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('payment_lock','payment_expire_scope','payment_slots','payment_create_hold','payment_token_guard','payment_confirm','payment_fail','payment_expire_holds','payment_walk_in') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.signature);
  END LOOP;
END $$;
COMMIT;

-- Rollback (drops only this module; export payment audit records first):
-- BEGIN;
-- DROP TRIGGER IF EXISTS payment_token_reservations ON public.tokens;
-- DROP FUNCTION IF EXISTS public.payment_token_guard();
-- DROP FUNCTION IF EXISTS public.payment_confirm(text,uuid,uuid,boolean,text);
-- DROP FUNCTION IF EXISTS public.payment_create_hold(uuid,uuid,date,text,integer);
-- DROP FUNCTION IF EXISTS public.payment_fail(text,text);
-- DROP FUNCTION IF EXISTS public.payment_expire_holds();
-- DROP FUNCTION IF EXISTS public.payment_walk_in(uuid,uuid,uuid,text,text,text,timestamptz,text,date,boolean);
-- DROP FUNCTION IF EXISTS public.payment_slots(uuid,date);
-- DROP FUNCTION IF EXISTS public.payment_expire_scope(uuid,date);
-- DROP FUNCTION IF EXISTS public.payment_lock(uuid,date,uuid);
-- DROP TABLE IF EXISTS public.payments;
-- DROP TABLE IF EXISTS public.slot_holds;
-- ALTER TABLE public.clinics DROP COLUMN IF EXISTS online_payment_required;
-- COMMIT;
