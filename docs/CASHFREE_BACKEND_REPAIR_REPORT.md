# DISHA PYQ — Cashfree + Supabase Backend Repair: Implementation & Evidence

**Date:** 2026-11-29
**Project:** `eaidivceejkdqsshlraj` (live), source `Disha-`
**Mode:** PRODUCTION credentials used for read-only probes only. **No real payment was completed.**

---

## 1. What was changed (all verified live)

### 1.1 Critical activation repair — ROOT CAUSE FOUND
The live `activate_user_subscription` RPC wrote `profiles.premium_plan_id` and `profiles.vip_expiry`,
but those two columns were missing in the live database (the repo migration
`20261129_fix_profiles_premium_columns.sql` had never been applied). Every premium
activation therefore raised `42703` and rolled back — exactly the reported
"payment done but VIP not activated" failure.

Applied the migration live and verified both columns now exist.
Rolled-back dry run of the complete activation path (insert PENDING order → RPC → profile +
transaction + audit rows → ROLLBACK) completed **without error** and left `0` rows behind.

### 1.2 New migration `supabase/migrations/20261129_payment_hardening.sql` (applied)
- `orders`: added `expires_at`, `platform`, `cf_order_status` + supporting indexes.
- New tables: `payment_transactions` (unique `cf_payment_id`), `cashfree_webhook_events`
  (unique fingerprint), `payment_audit_logs`.
- New read-only views: `payment_orders`, `subscription_plans` (maps the existing JSONB plan
  config — no duplicate plan table, single source of truth preserved).
- RLS on all new tables: students read only their own transactions; webhook/audit rows are
  admin-only; no client write policies.
- Removed the permissive `Users can insert their own orders` policy (it allowed a student to
  insert `status='PAID'`). The pinned `PENDING_VERIFICATION` UPI policy remains.
- New triggers: `trg_protect_payment_writes` (clients cannot set paid status / update orders),
  `trg_protect_profiles_premium` (clients cannot self-grant Premium), and
  `trg_record_payment_settlement` (auto-creates verified transaction + audit rows on PAID).
- Least privilege: privileged activation RPCs revoked from `PUBLIC/anon/authenticated`.

Verified all five new objects exist with the expected relation kinds (3 tables, 2 views).

### 1.3 Missing Edge Functions implemented and deployed
| Function | Purpose | Result |
|---|---|---|
| `cashfree-payment-status` | Trusted per-order status + on-demand reconciliation | deployed v2, verified |
| `cashfree-payment-history` | Ownership-scoped paginated verified transactions | deployed v2, verified |
| `cashfree-reconcile` | Secret-protected bulk recovery of stale pending orders | deployed v2, verified |
| `cashfree-activate-premium` | Gateway-verified atomic activation | deployed v2, verified |

New secrets set: `RECONCILE_SECRET`, `CASHFREE_API_VERSION=2025-01-01` (values never printed).

Deploy note: the Management API `POST /functions` JSON route stores raw source and causes
`BOOT_ERROR`; the working route is `POST /functions/deploy?slug=...` with multipart `file`
and `metadata` (entrypoint `index.ts`). All new functions were redeployed that way.

### 1.4 API version standardized
Order APIs now send `x-api-version: 2025-01-01` in `create-cashfree-order`,
`verify-cashfree-order`, `cashfree-webhook`, `admin-manage-orders` and all new functions.
Subscription APIs keep `2026-01-01`. Live read-only probe returned HTTP 200 for
2023-08-01, 2025-01-01 and 2026-01-01; a real order-create call with 2025-01-01 returned
`success:true` and a valid `paymentSessionId` (test order removed afterwards).

### 1.5 Admin revenue
`admin-manage-orders` `stats` now computes revenue exclusively from
`payment_transactions` with `status='SUCCESS'` and a non-null `verified_at`; order status
counts remain separate. Deployed v7 (non-admin call correctly returns 403).

### 1.6 Frontend handoff (from the immediately preceding task)
Direct Cashfree hosted checkout URL `https://api.cashfree.com/checkout/?payment_session_id=…`
for one-time payments (bypasses the bridge that produced "nothing happened"), plus an
animated full-screen handoff curtain and fade-slide status transitions in
`PremiumUpgradeModal.tsx`.

---

## 2. Executed tests (evidence)

| Test | Method | Actual result |
|---|---|---|
| Activation RPC dry run | rolled-back SQL transaction | no error, 0 leftover rows |
| New tables/views exist | `pg_class` query | 3 tables + 2 views present |
| Profile columns restored | `information_schema` query | both columns present |
| `cashfree-payment-history` no JWT | live HTTP | 401 `unauthorized` |
| `cashfree-payment-history` with JWT | live HTTP | 200, empty history, pagination object |
| `cashfree-payment-status` own order | live HTTP | 200, status PENDING, gateway ACTIVE, no secret leaked |
| `cashfree-payment-status` foreign/unknown order | live HTTP | 404 `order_not_found` |
| `cashfree-activate-premium` unpaid order | live HTTP | 200 `success:false`, gateway ACTIVE (no activation) |
| `cashfree-reconcile` no secret | live HTTP | 401 `unauthorized` |
| `cashfree-reconcile` with secret | live HTTP | 200, scanned 40, paid 0, failed 0, active 39, errors 0 |
| Order creation on API v2025-01-01 | live HTTP with JWT | 200, valid session; test order deleted |
| Admin stats authorization | live HTTP | 403 for non-admin |
| Webhook signature code | static review | HMAC-SHA256 over raw `timestamp+body`, constant-time compare, 5-min replay window, `verify_jwt=false` only on webhook |

---

## 3. Tests NOT executed (do not mark as passed)

Sandbox credentials were not available; the configured keys are **production**. Therefore the
following were deliberately **not run** to avoid charging real customers:

- Successful UPI / card / net-banking payments (all three).
- Failed, cancelled, pending, late-authorization and app-switching flows.
- Real delayed/duplicate/invalid-signature webhook delivery (signature code reviewed, not
  exercised with a signed production event).
- Wrong amount / wrong order ID against a real success event.
- Refund processing (no refunds are supported by this app by design).
- Android native SDK callback (`capacitor-plugin-cashfree-pg` is installed but unused; the app
  currently uses the direct hosted checkout URL in a Chrome Custom Tab).
- Full 30-case Android + website sandbox acceptance matrix from the brief.

These are marked **NOT RUN**, not passed. To execute them, supply Cashfree **Test**
App ID/Secret and switch `CASHFREE_ENV`/gateway config to `SANDBOX`.

---

## 4. Remaining gaps / operational notes

- `pg_cron` is not installed, so scheduled reconciliation cannot be enabled from SQL. The
  `cashfree-reconcile` endpoint is ready; wire it to a scheduler once pg_cron is enabled.
  On-app-restart recovery already exists (`recoverPendingOrder` → server verification).
- 25 of 26 profiles are already flagged Premium (pre-existing data). No historical data was
  modified; do not revoke without an explicit business decision.
- `orders` still holds 40 PENDING rows; reconciliation reports them ACTIVE at the gateway.
  They were left untouched.
- The native Android Cashfree plugin remains registered but unused; the supported path is the
  direct hosted checkout page, which is what the in-app browser opens.
- `.env.example` still lacks server-side secret names; add them in a separate docs-only change.
- Frontend build/APK rebuild was in progress at the time of writing; the shipped APK must be
  rebuilt after this backend change for the new animated handoff to be present.
