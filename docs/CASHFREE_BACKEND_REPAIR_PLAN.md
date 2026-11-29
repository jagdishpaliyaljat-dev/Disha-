# DISHA PYQ — Cashfree + Supabase Backend Repair: Audit & Migration Plan

**Date:** 2026-11-29
**Scope:** Live Supabase project `eaidivceejkdqsshlraj` + local source at `Disha-`
**Method:** Live Management API SQL audit (read-only), local source inspection, read-only Cashfree API probes.
**Secret policy:** only key names are recorded here. No secret values appear in this file or in tool output.

---

## 1. Phase 1 — Live audit evidence

### 1.1 Tables actually present (`public`, 28 base tables)

Payment-relevant: `orders`, `user_subscriptions`, `cashfree_subscriptions`,
`cashfree_subscription_charges`, `profiles`, `app_settings`.
`payments` is a **VIEW** (`relkind=v`), not a table — do not recreate it.
`cashfree_subscriptions` currently has 0 rows; `orders` has 41 rows (1 PAID, 40 PENDING).

### 1.2 Required artifact → existing implementation map

| Requested | Existing | Action |
|---|---|---|
| `subscription_plans` | `app_settings` key `premium_plans_config` (JSONB array) | Expose as a **view**, keep JSONB as single source of truth. No duplicate table. |
| `payment_orders` | `orders` (UUID pk, order_id, user_id, amount, currency, plan_id, status, session, timestamps) | Add missing `expires_at`, `platform` columns; expose compatibility **view** `payment_orders`. |
| `payment_transactions` | Cashfree fields on `orders` + `cashfree_subscription_charges` | Create real table with unique `(cf_payment_id)`, FK to `orders`. |
| `cashfree_webhook_events` | none | Create table with unique fingerprint + idempotency. |
| `user_subscriptions` | exists (id, user_id, plan_id, order_id, status, starts_at, expires_at) | Keep; add constraints/indexes only where missing. Unique index on `order_id` already present. |
| `payment_audit_logs` | none | Create table. |
| `cashfree-create-order` | `create-cashfree-order` v10, verify_jwt=true | Keep canonical name; document alias mapping. |
| `cashfree-verify-payment` | `verify-cashfree-order` v6, verify_jwt=true | Keep canonical name; document alias mapping. |
| `cashfree-webhook` | exists v9, verify_jwt=false (correct) | Keep; already verifies HMAC over raw `timestamp + body`. |
| `cashfree-payment-status` | none | Add. |
| `cashfree-payment-history` | none | Add. |
| `cashfree-reconcile` | none | Add (protected). |
| `cashfree-activate-premium` | RPC `activate_user_subscription` exists but is **broken** | Repair RPC; add thin Edge Function wrapper. |
| `cashfree-subscription` | exists v3 | Keep (AutoPay mandates). |

### 1.3 Critical findings (must fix before any production use)

**CF-CRIT-01 — Premium activation RPC references columns that do not exist.**
Live `activate_user_subscription(...)` executes:
```sql
UPDATE public.profiles SET is_premium = true, premium_plan_id = p_plan_id,
       premium_plan = p_plan_id, vip_expiry = v_expires_at, premium_until = v_expires_at ...
```
Live `profiles` columns are: `id, email, display_name, photo_url, role, created_at, updated_at,
status, blocked, target_exam, daily_goal_questions, streak_days, is_premium, premium_plan,
premium_until`. `premium_plan_id` and `vip_expiry` **do not exist** → every activation raises
`42703` and rolls back. This explains "payment succeeded but VIP not activated" reports.
Fix: use only real columns; add audit log; keep atomic row lock and idempotency.

**CF-CRIT-02 — Any authenticated user can insert an arbitrary order.**
Policy `Users can insert their own orders` has `WITH CHECK (auth.uid() = user_id)` only — a
student can insert `status='PAID'` directly. Users must never create a verified transaction.
Fix: restrict client inserts to `PENDING` / `PENDING_VERIFICATION` with bounded amount;
all authoritative writes go through service-role Edge Functions.

**CF-CRIT-03 — Any authenticated user can rewrite another student's premium flags.**
Policy `Profiles updateable` check includes `OR (id IS NOT NULL)`, which is always true.
Role is protected by trigger `trg_protect_profiles_role`, but `is_premium`, `premium_plan`,
`premium_until` are not. Fix: add a BEFORE UPDATE trigger restoring premium columns unless
the change comes from an admin/service-role context.

**CF-OBS-01 — 25 of 26 profiles are flagged premium.** Pre-existing data; do not delete or
silently revoke. Report only. One PAID order exists with a matching subscription (no orphan).

**CF-OBS-02 — API version drift.** Edge functions send `x-api-version: 2023-08-01` (orders)
and `2026-01-01` (subscriptions). Read-only probe against the live merchant account returned
HTTP 200 for 2023-08-01, 2025-01-01 and 2026-01-01 on `GET /pg/orders/{order_id}`.
Standardize order APIs on `2025-01-01` as required; leave subscription API version unchanged
until a subscription probe confirms compatibility.

**CF-OBS-03 — Secrets present:** `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`,
`APP_URL` plus Supabase defaults. No client-side secret exposure found. `pg_cron` is **not**
installed, so scheduled reconciliation cannot be enabled yet; use on-demand + webhook recovery.

### 1.4 Signature verification (already correct — preserve)
`supabase/functions/cashfree-webhook/index.ts:20-47` computes
`Base64(HMAC_SHA256(timestamp + RAW_BODY, merchant_secret))` and compares in constant time.
`verify_jwt=false` on that function only — correct. Do not weaken.

---

## 2. Phase 2–3 — Migration plan (ordered, applied via Management API)

1. `20261129_payment_hardening.sql`
   - Add `orders.expires_at timestamptz`, `orders.platform text default 'web'`; backfill.
   - Create `payment_transactions`, `cashfree_webhook_events`, `payment_audit_logs`.
   - Create views `payment_orders`, `subscription_plans` (read-only mapping, no duplicated data).
   - Indexes: `(user_id, created_at desc)`, `(status, created_at)`, `(cf_payment_id)` unique,
     webhook fingerprint unique, audit `(order_id, created_at desc)`.
   - RLS on all new tables; SELECT own rows only; no client INSERT/UPDATE/DELETE.
   - Replace permissive `orders` INSERT policy; add `protect_profiles_premium` trigger.
   - Repair `activate_user_subscription` (real columns + audit log + verified-payment guard).
   - `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated` on privileged RPCs; grant only service_role.
2. Deploy missing Edge Functions (status, history, reconcile, activation wrapper) with JWT on;
   webhook remains JWT-off but signature-verified.
3. Wire frontend recovery to `cashfree-payment-status`; keep the existing direct hosted checkout
   URL (deployed in `dist`) and the animated handoff.
4. Verify with read-only/probe tests; do not charge real money (production keys).
5. Provide test report with explicitly unexecuted sandbox cases marked as such.

No historical payment rows will be deleted. No plans table duplication. No unrelated features touched.
