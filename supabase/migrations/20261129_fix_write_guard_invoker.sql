-- ============================================================================
-- FIX: the two write-guard triggers were declared SECURITY DEFINER, so
-- current_user was always the function owner (postgres) and the trusted-call
-- bypass fired for every caller — allowing student self-grant of Premium.
-- Switching to SECURITY INVOKER makes current_user the real PostgREST role.
-- No table privileges are needed by these guards, so invoker rights are safe.
-- Verified with a live self-grant attempt after deployment.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.protect_payment_writes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
DECLARE
  v_role TEXT := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF current_user IN ('postgres', 'service_role') OR v_role = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('PENDING', 'PENDING_VERIFICATION', 'ACTIVE') THEN
      RAISE EXCEPTION 'Clients may only create pending payment orders';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Payment orders can only be updated by the payment backend';
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.protect_profiles_premium()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
DECLARE
  v_role TEXT := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF current_user IN ('postgres', 'service_role') OR v_role = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF public.is_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.is_premium IS DISTINCT FROM OLD.is_premium
     OR NEW.premium_plan IS DISTINCT FROM OLD.premium_plan
     OR NEW.premium_plan_id IS DISTINCT FROM OLD.premium_plan_id
     OR NEW.premium_until IS DISTINCT FROM OLD.premium_until
     OR NEW.vip_expiry IS DISTINCT FROM OLD.vip_expiry THEN
    RAISE EXCEPTION 'Premium status can only be changed by the payment backend or an administrator';
  END IF;
  RETURN NEW;
END;
$fn$;

NOTIFY pgrst, 'reload schema';
