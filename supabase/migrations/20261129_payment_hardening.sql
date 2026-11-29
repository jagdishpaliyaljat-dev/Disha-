-- ============================================================================
-- DISHA PYQ — Cashfree payment backend hardening (2026-11-29)
-- Additive only: no payment rows are deleted, no existing table is renamed.
-- Maps requested artifacts onto the existing `orders` source of truth.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Extend the authoritative order table without changing existing columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'web',
  ADD COLUMN IF NOT EXISTS cf_order_status TEXT;

UPDATE public.orders
   SET expires_at = COALESCE(expires_at, created_at + INTERVAL '1 day')
 WHERE expires_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_user_created
  ON public.orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created
  ON public.orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_expires_at
  ON public.orders (expires_at)
  WHERE status IN ('PENDING', 'ACTIVE', 'PENDING_VERIFICATION');

-- ---------------------------------------------------------------------------
-- 2. Verified payment transactions (one row per successful Cashfree payment)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          TEXT NOT NULL REFERENCES public.orders(order_id) ON DELETE CASCADE,
  cf_order_id       TEXT,
  cf_payment_id     TEXT NOT NULL UNIQUE,
  amount            NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency          TEXT NOT NULL DEFAULT 'INR',
  status            TEXT NOT NULL DEFAULT 'PENDING',
  payment_method    TEXT,
  gateway_response  JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_created
  ON public.payment_transactions (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_status
  ON public.payment_transactions (status);

-- ---------------------------------------------------------------------------
-- 3. Idempotent webhook event ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cashfree_webhook_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_fingerprint  TEXT NOT NULL UNIQUE,
  event_type         TEXT,
  order_id           TEXT,
  payment_id         TEXT,
  payload            JSONB NOT NULL DEFAULT '{}'::jsonb,
  processing_status  TEXT NOT NULL DEFAULT 'RECEIVED',
  processing_error   TEXT,
  received_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_webhook_events_order
  ON public.cashfree_webhook_events (order_id, received_at DESC);

-- ---------------------------------------------------------------------------
-- 4. General payment audit trail (source: API / WEBHOOK / RECONCILIATION / ADMIN)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_audit_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type      TEXT NOT NULL,
  order_id        TEXT,
  user_id         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  previous_status TEXT,
  new_status      TEXT,
  source          TEXT NOT NULL DEFAULT 'SYSTEM'
                    CHECK (source IN ('API','WEBHOOK','RECONCILIATION','ADMIN','SYSTEM')),
  details         JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_audit_order_created
  ON public.payment_audit_logs (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_audit_user_created
  ON public.payment_audit_logs (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 5. Compatibility views — no duplicated configuration data
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.payment_orders AS
SELECT
  o.id                       AS payment_order_id,
  o.order_id,
  o.user_id,
  o.plan_id,
  o.amount,
  o.currency,
  o.platform,
  o.status                   AS payment_status,
  o.cf_order_status,
  o.payment_session_id,
  o.cf_payment_id,
  o.payment_method,
  o.created_at,
  o.updated_at,
  o.paid_at,
  o.expires_at               AS order_expiry_at
FROM public.orders o;

CREATE OR REPLACE VIEW public.subscription_plans AS
SELECT
  p->>'id'                              AS plan_id,
  p->>'name'                            AS plan_name,
  (p->>'amount')::numeric(12,2)         AS amount,
  COALESCE(p->>'currency', 'INR')       AS currency,
  (p->>'durationDays')::integer         AS duration_days,
  COALESCE((p->>'isActive')::boolean, true)  AS is_active,
  COALESCE((p->>'isPopular')::boolean, false) AS is_popular
FROM public.app_settings s
CROSS JOIN LATERAL jsonb_array_elements(s.value) AS p
WHERE s.key = 'premium_plans_config';

-- ---------------------------------------------------------------------------
-- 6. RLS: users read only their own rows; nobody writes payment state directly
-- ---------------------------------------------------------------------------
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashfree_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own payment transactions" ON public.payment_transactions;
CREATE POLICY "Users can view their own payment transactions"
  ON public.payment_transactions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.orders o
     WHERE o.order_id = payment_transactions.order_id
       AND o.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Admins can view webhook events" ON public.cashfree_webhook_events;
CREATE POLICY "Admins can view webhook events"
  ON public.cashfree_webhook_events FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can view payment audit logs" ON public.payment_audit_logs;
CREATE POLICY "Admins can view payment audit logs"
  ON public.payment_audit_logs FOR SELECT TO authenticated
  USING (public.is_admin());

-- The broad client INSERT policy allowed a student to insert status='PAID'.
-- Only the pinned manual-UPI pending policy may remain.
DROP POLICY IF EXISTS "Users can insert their own orders" ON public.orders;

-- ---------------------------------------------------------------------------
-- 7. Server-side write guards (service_role / postgres are exempt)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_payment_writes()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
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

DROP TRIGGER IF EXISTS trg_protect_payment_writes ON public.orders;
CREATE TRIGGER trg_protect_payment_writes
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.protect_payment_writes();

-- Prevent client-side self-granting of Premium via the permissive profiles policy.
CREATE OR REPLACE FUNCTION public.protect_profiles_premium()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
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

DROP TRIGGER IF EXISTS trg_protect_profiles_premium ON public.profiles;
CREATE TRIGGER trg_protect_profiles_premium
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profiles_premium();

-- ---------------------------------------------------------------------------
-- 8. Automatic verified-transaction + audit records on PAID transitions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_payment_settlement()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_source TEXT := CASE
    WHEN coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
      THEN 'API'
    ELSE 'SYSTEM'
  END;
BEGIN
  IF NEW.status = 'PAID' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.cf_payment_id IS NOT NULL THEN
      INSERT INTO public.payment_transactions (
        order_id, cf_order_id, cf_payment_id, amount, currency, status,
        payment_method, gateway_response, verified_at
      ) VALUES (
        NEW.order_id, NEW.order_id, NEW.cf_payment_id, NEW.amount,
        COALESCE(NEW.currency, 'INR'), 'SUCCESS', NEW.payment_method,
        jsonb_build_object(
          'order_id', NEW.order_id,
          'amount', NEW.amount,
          'payment_session_id', NEW.payment_session_id,
          'cf_subscription_id', NEW.cf_subscription_id
        ), now()
      )
      ON CONFLICT (cf_payment_id) DO UPDATE
        SET status = 'SUCCESS',
            verified_at = now(),
            payment_method = COALESCE(EXCLUDED.payment_method, payment_transactions.payment_method);
    END IF;

    INSERT INTO public.payment_audit_logs (
      event_type, order_id, user_id, previous_status, new_status, source, details
    ) VALUES (
      'ORDER_PAID', NEW.order_id, NEW.user_id, OLD.status, NEW.status, v_source,
      jsonb_build_object('amount', NEW.amount, 'cf_payment_id', NEW.cf_payment_id)
    );
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.payment_audit_logs (
      event_type, order_id, user_id, previous_status, new_status, source, details
    ) VALUES (
      'ORDER_STATUS_CHANGE', NEW.order_id, NEW.user_id, OLD.status, NEW.status, v_source,
      jsonb_build_object('amount', NEW.amount)
    );
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_record_payment_settlement ON public.orders;
CREATE TRIGGER trg_record_payment_settlement
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.record_payment_settlement();

-- ---------------------------------------------------------------------------
-- 9. Least privilege on activation / administrative RPCs
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.activate_user_subscription(uuid, text, text, text, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_user_subscription(uuid, text, text, text, text, numeric) TO service_role;

REVOKE EXECUTE ON FUNCTION public.activate_cashfree_subscription_renewal(text, text, numeric, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mark_cashfree_subscription(text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
