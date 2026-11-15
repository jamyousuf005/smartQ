-- supabase/migrations/0015_allow_clinic_owner_link.sql
-- Fix: Use auth.role() and session_user/current_user to detect service_role and allow clinic owners to set clinic_id.

CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger AS $$
BEGIN
  -- 1. Always allow service_role / postgres / supabase_admin backend clients
  IF current_user IN ('service_role', 'postgres', 'supabase_admin') 
     OR session_user IN ('service_role', 'postgres', 'supabase_admin')
     OR COALESCE(auth.role(), '') = 'service_role'
     OR COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- 2. Prevent users from altering their role
  IF (OLD.role IS DISTINCT FROM NEW.role) THEN
    RAISE EXCEPTION 'Unauthorized: Users cannot modify their own role.';
  END IF;

  -- 3. Check if clinic_id is being changed
  IF (OLD.clinic_id IS DISTINCT FROM NEW.clinic_id) THEN
    -- Allow user if they are the owner of the clinic being attached
    IF (NEW.clinic_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.clinics
      WHERE id = NEW.clinic_id AND owner_id = auth.uid()
    )) THEN
      RETURN NEW;
    END IF;

    -- Also allow if user is an admin setting their initial clinic_id
    IF (OLD.clinic_id IS NULL AND OLD.role = 'admin') THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Unauthorized: Users cannot modify their own role or clinic_id.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
