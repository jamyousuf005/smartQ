-- Follow-up to 0018: release checkout attempts that never produced a URL,
-- protect confirmed slots from later walk-ins, and block amount-mismatch rebooks.
BEGIN;

CREATE OR REPLACE FUNCTION public.payment_abandon_checkout(p_payment uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments; h slot_holds;
BEGIN
  SELECT * INTO p FROM payments WHERE id=p_payment;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO h FROM slot_holds WHERE id=p.hold_id;
  PERFORM payment_lock(p.doctor_id,h.appointment_date,p.patient_id);
  UPDATE payments SET status='failed',failure_reason='CHECKOUT_SETUP_FAILED',updated_at=now()
    WHERE id=p.id AND status='created' AND tracker IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE slot_holds SET status='cancelled',updated_at=now() WHERE id=h.id AND status='active';
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.payment_rebook(p_payment uuid,p_clinic uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments;
BEGIN
  SELECT * INTO p FROM payments WHERE id=p_payment AND clinic_id=p_clinic;
  IF NOT FOUND THEN RETURN jsonb_build_object('errorCode','PAYMENT_NOT_FOUND'); END IF;
  PERFORM payment_lock(p.doctor_id,(SELECT appointment_date FROM slot_holds WHERE id=p.hold_id),p.patient_id);
  SELECT * INTO p FROM payments WHERE id=p_payment FOR UPDATE;
  IF p.failure_reason='PAYMENT_AMOUNT_MISMATCH' THEN
    RETURN jsonb_build_object('errorCode','PAYMENT_AMOUNT_MISMATCH');
  END IF;
  RETURN payment_confirm(NULL,p.id,p_clinic,true,NULL);
END $$;

-- Match the global advisory-lock order even when one cleanup transaction
-- expires holds across several doctors. Avoid opposing lock orders at boot.
CREATE OR REPLACE FUNCTION public.payment_expire_holds() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h record;
BEGIN
  FOR h IN SELECT DISTINCT doctor_id,appointment_date,
    hashtext('doctor_slot:'||doctor_id::text||':'||appointment_date::text) AS lock_key
    FROM slot_holds WHERE status='active' AND expires_at<=now() ORDER BY lock_key LOOP
    PERFORM payment_lock(h.doctor_id,h.appointment_date,NULL);
    PERFORM payment_expire_scope(h.doctor_id,h.appointment_date);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.payment_token_guard() RETURNS trigger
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
    AND NEW.estimated_time>=s.at AND NEW.estimated_time<s.at+d.avg_service_duration*interval '1 minute')
    OR EXISTS(SELECT 1 FROM appointments a CROSS JOIN LATERAL (
      SELECT CASE WHEN a.appointment_time ~ '^\d{2}:\d{2}(:\d{2})?$' THEN a.appointment_time::time ELSE NULL::time END AS time
    ) parsed CROSS JOIN LATERAL (
      SELECT ((a.appointment_date+parsed.time) AT TIME ZONE 'Asia/Karachi')
        +CASE WHEN parsed.time<d.start_time::time THEN interval '1 day' ELSE interval '0' END AS at
    ) s WHERE a.doctor_id=NEW.doctor_id AND a.appointment_date=NEW.appointment_date AND a.status<>'cancelled'
    AND NEW.estimated_time>=s.at AND NEW.estimated_time<s.at+d.avg_service_duration*interval '1 minute') THEN
    IF NEW.patient_id IS NOT NULL THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;
    -- Walk-ins have no chosen slot. Move a colliding estimate to the nearest
    -- free slot in this same queue rather than making the desk retry forever.
    SELECT slot_at INTO NEW.estimated_time FROM payment_slots(NEW.doctor_id,NEW.appointment_date)
      WHERE status='available' ORDER BY abs(extract(epoch FROM (slot_at-NEW.estimated_time))),slot_at LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.payment_abandon_checkout(uuid),public.payment_rebook(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.payment_abandon_checkout(uuid),public.payment_rebook(uuid,uuid) TO service_role;
COMMIT;

-- Rollback: restore payment_token_guard and payment_expire_holds from 0018
-- using CREATE OR REPLACE,
-- then DROP FUNCTION public.payment_abandon_checkout(uuid);
-- and DROP FUNCTION public.payment_rebook(uuid,uuid). No payment rows are deleted.
