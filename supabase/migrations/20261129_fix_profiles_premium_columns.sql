-- Ensure profiles table has all required columns for premium status
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS is_premium BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS premium_plan TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS premium_plan_id TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ DEFAULT NULL,
ADD COLUMN IF NOT EXISTS vip_expiry TIMESTAMPTZ DEFAULT NULL;
