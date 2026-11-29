-- ============================================================================
-- PUBLIC-SAFE PAYMENT GATEWAY SETTINGS
--
-- `payment_gateway_config` is admin-only because it contains the Cashfree
-- secret. Student clients still need the non-secret settings (gateway ON/OFF,
-- environment, UPI ID/QR details). This migration mirrors those safe fields
-- into a separate, publicly readable row.
--
-- The admin panel keeps both rows in sync on every save.
-- ============================================================================

INSERT INTO public.app_settings (key, value, description, updated_by)
SELECT
  'payment_gateway_public_config',
  jsonb_build_object(
    'cashfree', jsonb_build_object(
      'enabled', COALESCE((value -> 'cashfree' ->> 'enabled')::boolean, false),
      'environment', COALESCE(NULLIF(value -> 'cashfree' ->> 'environment', ''), 'PRODUCTION')
    ),
    'upi', COALESCE(value -> 'upi', '{}'::jsonb),
    'autoApprove', COALESCE((value ->> 'autoApprove')::boolean, false)
  ),
  'Public-safe payment gateway settings (no Cashfree secret)',
  'migration'
FROM public.app_settings
WHERE key = 'payment_gateway_config'
ON CONFLICT (key) DO NOTHING;

-- Default public row for projects that have not configured a gateway yet.
INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'payment_gateway_public_config',
  '{
    "cashfree": { "enabled": false, "environment": "PRODUCTION" },
    "upi": {
      "enabled": true,
      "upiId": "jagdishpaliyaljat@okhdfcbank",
      "payeeName": "Disha PYQ Online",
      "instructions": "Google Pay, PhonePe, Paytm या किसी भी UPI ऐप से QR कोड स्कैन करें या UPI ID पर भुगतान करें। भुगतान के बाद 12 अंकों का UTR / Transaction ID दर्ज करें।"
    },
    "autoApprove": false
  }'::jsonb,
  'Public-safe payment gateway settings (no Cashfree secret)',
  'migration'
)
ON CONFLICT (key) DO NOTHING;
