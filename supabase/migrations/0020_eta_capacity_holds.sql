-- Reserve each doctor's estimated consultation minutes, not chosen clock times.
-- Apply after 0018 and 0019. Existing token allocation and payment audit stay intact.
BEGIN;

ALTER TABLE public.slot_holds ADD COLUMN IF NOT EXISTS reserved_minutes integer;
ALTER TABLE public.slot_holds ADD COLUMN IF NOT EXISTS estimated_at timestamptz;
UPDATE public.slot_holds h SET
  reserved_minutes=coalesce(h.reserved_minutes,greatest(1,coalesce(d.avg_service_duration,15))),
  estimated_at=coalesce(h.estimated_at,
    ((h.appointment_date+h.slot_time::time) AT TIME ZONE 'Asia/Karachi')
    +CASE WHEN h.slot_time::time<d.start_time::time THEN interval '1 day' ELSE interval '0' END)
FROM public.doctors d WHERE d.id=h.doctor_id AND (h.reserved_minutes IS NULL OR h.estimated_at IS NULL);
ALTER TABLE public.slot_holds ALTER COLUMN reserved_minutes SET NOT NULL;
ALTER TABLE public.slot_holds ALTER COLUMN estimated_at SET NOT NULL;
ALTER TABLE public.slot_holds ADD CONSTRAINT slot_holds_positive_minutes CHECK (reserved_minutes>0);
-- ETA estimates can coincide or move. Only patient/doctor/day uniqueness applies.
DROP INDEX IF EXISTS public.slot_holds_one_active_per_slot;

CREATE FUNCTION public.payment_capacity(p_doctor uuid,p_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d doctors; c clinics; q queues; start_at timestamptz; end_at timestamptz; base_at timestamptz;
  day_name text; issued integer; standalone integer; holds integer; queued integer; held integer;
  remaining integer; free_minutes integer; free_tokens integer; available integer; reason text;
BEGIN
  SELECT * INTO d FROM doctors WHERE id=p_doctor;
  IF NOT FOUND THEN RAISE EXCEPTION 'DOCTOR_NOT_FOUND'; END IF;
  SELECT * INTO c FROM clinics WHERE id=d.clinic_id;
  IF p_date IS NULL OR d.avg_service_duration IS NULL OR d.avg_service_duration<=0
    OR d.max_tokens_per_day IS NULL OR d.max_tokens_per_day<=0
    OR d.start_time IS NULL OR d.end_time IS NULL THEN RAISE EXCEPTION 'INVALID_SCHEDULE'; END IF;
  BEGIN
    start_at:=(p_date+d.start_time::time) AT TIME ZONE 'Asia/Karachi';
    end_at:=(p_date+d.end_time::time) AT TIME ZONE 'Asia/Karachi';
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RAISE EXCEPTION 'INVALID_SCHEDULE'; END;
  IF end_at<=start_at THEN end_at:=end_at+interval '1 day'; END IF;
  base_at:=greatest(now(),start_at);
  remaining:=greatest(0,floor(extract(epoch FROM(end_at-base_at))/60)::integer);
  day_name:=(ARRAY['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])[extract(dow FROM p_date)::integer+1];
  SELECT * INTO q FROM queues WHERE doctor_id=d.id AND date=p_date;

  SELECT count(*),coalesce(sum(CASE
    WHEN t.status IN ('waiting','pending','checked_in') THEN d.avg_service_duration
    -- Queue state changes include pause/resume. Conservatively restart the
    -- in-progress estimate on resume instead of counting paused time as work.
    WHEN t.status='in_progress' THEN greatest(1,d.avg_service_duration
      -greatest(0,floor(extract(epoch FROM(now()-greatest(coalesce(t.updated_at,t.created_at,now()),
        coalesce(q.updated_at,t.updated_at,t.created_at,now()))))/60))::integer)
    ELSE 0 END),0) INTO issued,queued
  FROM tokens t WHERE t.doctor_id=d.id AND t.appointment_date=p_date AND t.status<>'cancelled';
  SELECT count(*),queued+coalesce(sum(CASE WHEN a.status='scheduled' THEN d.avg_service_duration ELSE 0 END),0)
    INTO standalone,queued FROM appointments a
    WHERE a.doctor_id=d.id AND a.appointment_date=p_date AND a.token_id IS NULL AND a.status<>'cancelled';
  SELECT count(*),coalesce(sum(h.reserved_minutes),0) INTO holds,held FROM slot_holds h
    WHERE h.doctor_id=d.id AND h.appointment_date=p_date AND h.status='active' AND h.expires_at>now();
  issued:=issued+standalone;
  free_minutes:=greatest(0,remaining-queued-held);
  free_tokens:=greatest(0,d.max_tokens_per_day-issued-holds);
  available:=least(free_tokens,free_minutes/d.avg_service_duration);

  reason:=CASE
    WHEN now()>=end_at THEN 'SHIFT_ENDED'
    WHEN p_date>((now() AT TIME ZONE 'Asia/Karachi')::date+coalesce(c.advance_booking_days,15)) THEN 'DATE_OUT_OF_RANGE'
    WHEN d.is_available=false THEN 'DOCTOR_ON_BREAK'
    WHEN coalesce(array_length(d.working_days,1),0)>0 AND NOT d.working_days::text ILIKE '%'||day_name||'%' THEN 'DOCTOR_NOT_WORKING_ON_DAY'
    WHEN coalesce(array_length(c.working_days,1),0)>0 AND NOT c.working_days::text ILIKE '%'||day_name||'%' THEN 'CLINIC_CLOSED'
    WHEN EXISTS(SELECT 1 FROM clinic_leaves l WHERE l.clinic_id=d.clinic_id AND (l.doctor_id IS NULL OR l.doctor_id=d.id) AND l.date=p_date) THEN 'DOCTOR_ON_LEAVE'
    WHEN q.is_paused THEN 'QUEUE_PAUSED'
    WHEN q.is_active=false AND NOT(now()>=start_at AND now()<end_at) THEN 'QUEUE_CLOSED'
    WHEN free_tokens=0 THEN 'QUEUE_FULL'
    WHEN available=0 THEN 'SHIFT_LIMIT_REACHED'
    ELSE NULL END;
  RETURN jsonb_build_object('mode','eta_capacity','doctorId',d.id,'date',p_date,
    'amountPkr',d.consultation_fee,'onlinePaymentRequired',c.online_payment_required,
    'consultationMinutes',d.avg_service_duration,'dailyTokenCap',d.max_tokens_per_day,
    'issuedTokens',issued,'activeHolds',holds,'remainingDailyTokens',free_tokens,
    'remainingShiftMinutes',remaining,'queuedMinutes',queued,'heldMinutes',held,'availableMinutes',free_minutes,
    'availableTokens',CASE WHEN reason IS NULL THEN available ELSE 0 END,'canBook',reason IS NULL,'reason',reason,
    'estimatedWaitMinutes',queued+held,'estimatedAt',base_at+(queued+held)*interval '1 minute',
    'queueEstimatedAt',base_at+queued*interval '1 minute','shiftStartsAt',start_at,'shiftEndsAt',end_at);
END $$;

-- Compatibility for an older Express deployment during rollout: one calculated
-- ETA, never a selectable appointment grid. New clients use capacity fields.
CREATE OR REPLACE FUNCTION public.payment_slots(p_doctor uuid,p_date date)
RETURNS TABLE(slot_time text,slot_at timestamptz,status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c jsonb; eta timestamptz;
BEGIN
  c:=payment_capacity(p_doctor,p_date); eta:=(c->>'estimatedAt')::timestamptz;
  RETURN QUERY SELECT to_char(eta AT TIME ZONE 'Asia/Karachi','HH24:MI:SS'),eta,
    CASE WHEN (c->>'canBook')::boolean THEN 'available' WHEN c->>'reason'='SHIFT_ENDED' THEN 'past' ELSE 'booked' END;
END $$;

CREATE OR REPLACE FUNCTION public.payment_create_hold(p_patient uuid,p_doctor uuid,p_date date,p_slot text DEFAULT NULL,p_minutes integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d doctors; h slot_holds; p payments; c jsonb;
BEGIN
  PERFORM payment_lock(p_doctor,p_date,p_patient);
  PERFORM payment_expire_scope(p_doctor,p_date);
  SELECT * INTO d FROM doctors WHERE id=p_doctor FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('errorCode','DOCTOR_NOT_FOUND'); END IF;
  IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_patient AND role='patient') THEN RETURN jsonb_build_object('errorCode','FORBIDDEN'); END IF;
  IF NOT EXISTS(SELECT 1 FROM clinics WHERE id=d.clinic_id AND online_payment_required) THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_REQUIRED'); END IF;
  SELECT * INTO h FROM slot_holds WHERE patient_id=p_patient AND doctor_id=p_doctor AND appointment_date=p_date AND status='active' AND expires_at>now();
  IF FOUND THEN
    SELECT * INTO p FROM payments WHERE hold_id=h.id;
    RETURN jsonb_build_object('errorCode','HOLD_EXISTS','holdId',h.id,'tracker',p.tracker,'expiresAt',h.expires_at,
      'amountPkr',p.amount_pkr,'date',h.appointment_date,'slotTime',h.slot_time,'estimatedAt',h.estimated_at,'reservedMinutes',h.reserved_minutes);
  END IF;
  c:=payment_capacity(p_doctor,p_date);
  IF NOT(c->>'canBook')::boolean THEN RETURN jsonb_build_object('errorCode',c->>'reason'); END IF;
  IF EXISTS(SELECT 1 FROM tokens WHERE patient_id=p_patient AND doctor_id=p_doctor AND appointment_date>=(now() AT TIME ZONE 'Asia/Karachi')::date AND status IN ('waiting','in_progress'))
    OR EXISTS(SELECT 1 FROM slot_holds WHERE patient_id=p_patient AND doctor_id=p_doctor AND appointment_date>=(now() AT TIME ZONE 'Asia/Karachi')::date AND status='active' AND expires_at>now()) THEN
    RETURN jsonb_build_object('errorCode','PATIENT_DOCTOR_LIMIT_REACHED');
  END IF;
  IF (SELECT count(*) FROM tokens WHERE patient_id=p_patient AND appointment_date>=(now() AT TIME ZONE 'Asia/Karachi')::date AND status IN ('waiting','in_progress'))
    +(SELECT count(*) FROM slot_holds WHERE patient_id=p_patient AND status='active' AND expires_at>now())>=3 THEN
    RETURN jsonb_build_object('errorCode','PATIENT_TOTAL_LIMIT_REACHED');
  END IF;
  IF d.consultation_fee IS NULL OR d.consultation_fee<=0 THEN RETURN jsonb_build_object('errorCode','INVALID_FEE'); END IF;
  INSERT INTO queues(clinic_id,doctor_id,date) VALUES(d.clinic_id,d.id,p_date) ON CONFLICT(doctor_id,date) DO NOTHING;
  PERFORM 1 FROM queues WHERE doctor_id=d.id AND date=p_date FOR UPDATE;
  INSERT INTO slot_holds(patient_id,clinic_id,doctor_id,appointment_date,slot_time,reserved_minutes,estimated_at,expires_at)
    VALUES(p_patient,d.clinic_id,d.id,p_date,to_char((c->>'estimatedAt')::timestamptz AT TIME ZONE 'Asia/Karachi','HH24:MI:SS'),
      d.avg_service_duration,(c->>'estimatedAt')::timestamptz,
      least(now()+make_interval(mins=>greatest(1,coalesce(p_minutes,5))),(c->>'shiftEndsAt')::timestamptz)) RETURNING * INTO h;
  INSERT INTO payments(hold_id,patient_id,clinic_id,doctor_id,amount_pkr)
    VALUES(h.id,p_patient,d.clinic_id,d.id,d.consultation_fee) RETURNING * INTO p;
  RETURN jsonb_build_object('holdId',h.id,'paymentId',p.id,'expiresAt',h.expires_at,'amountPkr',p.amount_pkr,
    'date',p_date,'slotTime',h.slot_time,'reservedMinutes',h.reserved_minutes,'estimatedAt',h.estimated_at,
    'estimatedWaitMinutes',(c->>'estimatedWaitMinutes')::integer);
END $$;

CREATE OR REPLACE FUNCTION public.payment_token_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c jsonb; h slot_holds; authorized boolean; required boolean;
BEGIN
  SELECT online_payment_required INTO required FROM clinics WHERE id=NEW.clinic_id;
  IF NOT coalesce(required,false) AND NOT EXISTS(SELECT 1 FROM slot_holds WHERE doctor_id=NEW.doctor_id
    AND appointment_date=NEW.appointment_date AND status='active' AND expires_at>now()) THEN RETURN NEW; END IF;
  PERFORM payment_lock(NEW.doctor_id,NEW.appointment_date,NEW.patient_id);
  PERFORM 1 FROM doctors WHERE id=NEW.doctor_id FOR SHARE;
  SELECT * INTO h FROM slot_holds WHERE id::text=current_setting('clinicq.payment_hold',true)
    AND patient_id=NEW.patient_id AND doctor_id=NEW.doctor_id AND appointment_date=NEW.appointment_date AND status='consumed';
  authorized:=FOUND;
  IF required AND NEW.patient_id IS NOT NULL AND NOT authorized THEN RAISE EXCEPTION 'PAYMENT_REQUIRED'; END IF;
  c:=payment_capacity(NEW.doctor_id,NEW.appointment_date);
  IF c->>'reason'='QUEUE_FULL' THEN RAISE EXCEPTION 'DAILY_CAP_REACHED'; END IF;
  -- A live reservation is already admitted capacity. Honor it during checkout;
  -- expired holds and desk bookings must pass the current minute calculation.
  IF c->>'reason' IS NOT NULL AND NOT(authorized AND h.expires_at>now() AND c->>'reason'='SHIFT_LIMIT_REACHED') THEN
    RAISE EXCEPTION '%',c->>'reason';
  END IF;
  IF authorized AND h.expires_at>now() AND (c->>'consultationMinutes')::integer>h.reserved_minutes
    AND (c->>'availableMinutes')::integer<(c->>'consultationMinutes')::integer THEN RAISE EXCEPTION 'SHIFT_LIMIT_REACHED'; END IF;
  NEW.estimated_time:=(c->>'queueEstimatedAt')::timestamptz;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.payment_confirm(p_tracker text DEFAULT NULL,p_payment uuid DEFAULT NULL,p_clinic uuid DEFAULT NULL,p_rebook boolean DEFAULT false,p_problem text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments; h slot_holds; c jsonb; t tokens; a uuid; reason text; live_hold boolean;
BEGIN
  SELECT * INTO p FROM payments WHERE (p_tracker IS NOT NULL AND tracker=p_tracker) OR (p_payment IS NOT NULL AND id=p_payment);
  IF NOT FOUND THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_FOUND'); END IF;
  IF p_rebook AND p.clinic_id IS DISTINCT FROM p_clinic THEN RETURN jsonb_build_object('errorCode','FORBIDDEN'); END IF;
  PERFORM payment_lock(p.doctor_id,(SELECT appointment_date FROM slot_holds WHERE id=p.hold_id),p.patient_id);
  PERFORM 1 FROM doctors WHERE id=p.doctor_id FOR SHARE;
  SELECT * INTO p FROM payments WHERE id=p.id FOR UPDATE;
  SELECT * INTO h FROM slot_holds WHERE id=p.hold_id FOR UPDATE;
  IF p.status='paid' OR p.resolution IS NOT NULL OR (p.status='needs_attention' AND NOT p_rebook) THEN
    RETURN jsonb_build_object('duplicate',true,'payment',to_jsonb(p));
  END IF;
  IF p_rebook AND p.status<>'needs_attention' THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_ACTIONABLE'); END IF;
  IF p_rebook AND p.failure_reason='PAYMENT_AMOUNT_MISMATCH' THEN RETURN jsonb_build_object('errorCode','PAYMENT_AMOUNT_MISMATCH'); END IF;
  IF p_problem IS NOT NULL THEN
    UPDATE payments SET status='needs_attention',paid_at=coalesce(paid_at,now()),failure_reason=p_problem,updated_at=now() WHERE id=p.id RETURNING * INTO p;
    UPDATE slot_holds SET status='expired',updated_at=now() WHERE id=h.id AND status='active';
    RETURN jsonb_build_object('payment',to_jsonb(p));
  END IF;
  BEGIN
    live_hold:=h.status='active' AND h.expires_at>now() AND NOT p_rebook;
    c:=payment_capacity(p.doctor_id,h.appointment_date);
    IF c->>'reason' IS NOT NULL AND NOT(live_hold AND c->>'reason' IN ('QUEUE_FULL','SHIFT_LIMIT_REACHED')) THEN
      RAISE EXCEPTION '%',c->>'reason';
    END IF;
    IF live_hold AND (c->>'issuedTokens')::integer+(c->>'activeHolds')::integer>(c->>'dailyTokenCap')::integer THEN RAISE EXCEPTION 'QUEUE_FULL'; END IF;
    UPDATE slot_holds SET status='consumed',updated_at=now() WHERE id=h.id;
    PERFORM set_config('clinicq.payment_hold',h.id::text,true);
    t:=book_token(p.clinic_id,p.doctor_id,p.patient_id,NULL,NULL,'waiting',(c->>'queueEstimatedAt')::timestamptz,NULL,h.appointment_date,false);
    -- book_token can reopen a stale queue before its token guard recalculates
    -- ETA. Keep this new appointment aligned with the returned token estimate.
    UPDATE appointments SET appointment_time=to_char(t.estimated_time AT TIME ZONE 'Asia/Karachi','HH24:MI:SS'),updated_at=now()
      WHERE token_id=t.id RETURNING id INTO a;
    IF a IS NULL THEN RAISE EXCEPTION 'APPOINTMENT_MISSING'; END IF;
    UPDATE slot_holds SET estimated_at=t.estimated_time,slot_time=to_char(t.estimated_time AT TIME ZONE 'Asia/Karachi','HH24:MI:SS'),updated_at=now() WHERE id=h.id;
    UPDATE payments SET status='paid',token_id=t.id,appointment_id=a,paid_at=coalesce(paid_at,now()),failure_reason=NULL,
      resolution=CASE WHEN p_rebook THEN 'rebooked' ELSE resolution END,
      resolved_at=CASE WHEN p_rebook THEN now() ELSE resolved_at END,updated_at=now() WHERE id=p.id RETURNING * INTO p;
    RETURN jsonb_build_object('payment',to_jsonb(p),'token',to_jsonb(t),'appointmentId',a,'reservedMinutes',h.reserved_minutes);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS reason=MESSAGE_TEXT;
    IF p_rebook THEN RETURN jsonb_build_object('errorCode','QUEUE_UNAVAILABLE','reason',reason); END IF;
    UPDATE payments SET status='needs_attention',paid_at=coalesce(paid_at,now()),failure_reason=reason,updated_at=now() WHERE id=p.id RETURNING * INTO p;
    UPDATE slot_holds SET status='expired',updated_at=now() WHERE id=h.id AND status='active';
    RETURN jsonb_build_object('payment',to_jsonb(p));
  END;
END $$;

REVOKE ALL ON FUNCTION public.payment_capacity(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.payment_capacity(uuid,date) TO service_role;
COMMIT;

-- Rollback of 0020: restore payment_slots/payment_create_hold/payment_confirm
-- from 0018 and payment_token_guard from 0019 using CREATE OR REPLACE (remove
-- the new defaults on payment_create_hold first with DROP/CREATE if needed).
-- Reapply 0018's service-role-only REVOKE/GRANT after any DROP/CREATE.
-- DROP FUNCTION public.payment_capacity(uuid,date);
-- ALTER TABLE public.slot_holds DROP CONSTRAINT slot_holds_positive_minutes;
-- ALTER TABLE public.slot_holds DROP COLUMN reserved_minutes, DROP COLUMN estimated_at;
-- Restore slot_holds_one_active_per_slot only after resolving any coinciding
-- ETA estimates. Never delete payment/booking audit rows to force rollback.
