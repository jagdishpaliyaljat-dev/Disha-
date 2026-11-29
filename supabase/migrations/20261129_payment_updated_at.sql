-- Add updated_at bookkeeping to the new payment ledger tables.
-- Safe/repeatable: no existing data is changed beyond setting the new column default.
ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.cashfree_webhook_events
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.payment_audit_logs
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.set_payment_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_payment_updated_at();

DROP TRIGGER IF EXISTS trg_webhook_events_updated_at ON public.cashfree_webhook_events;
CREATE TRIGGER trg_webhook_events_updated_at
  BEFORE UPDATE ON public.cashfree_webhook_events
  FOR EACH ROW EXECUTE FUNCTION public.set_payment_updated_at();

DROP TRIGGER IF EXISTS trg_payment_audit_updated_at ON public.payment_audit_logs;
CREATE TRIGGER trg_payment_audit_updated_at
  BEFORE UPDATE ON public.payment_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_payment_updated_at();

NOTIFY pgrst, 'reload schema';
