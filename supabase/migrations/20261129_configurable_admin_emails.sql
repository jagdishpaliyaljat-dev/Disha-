-- Migration: 20261129_configurable_admin_emails.sql
-- Description: Move the payment admin email allow-list out of source code into
-- app_settings so it can be managed from the admin panel without a redeploy.
-- The Edge Function and the frontend keep the old list as a bootstrap fallback.

INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'admin_emails',
  '[
    "jagdishpaliyaljat@gmail.com",
    "jagdishpaliyaljat2003@gmail.com",
    "zdpaliyal@gmail.com",
    "kamleshchoudhary96022@gmail.com",
    "disha2020prep@gmail.com"
  ]'::jsonb,
  'Verified admin email allow-list for payment gateway administration',
  'migration_20261129'
)
ON CONFLICT (key) DO NOTHING;
