# Cashfree UPI AutoPay (₹1 / 7-day trial) — Setup & Deployment

This document covers the **subscription** path added on top of the existing
one-time Cashfree orders. One-time orders (`monthly`, `yearly`, `lifetime`)
continue to use `POST /pg/orders` and are unaffected.

> ⚠️ No live paid order or real transaction was created while building this
> integration. Do all end-to-end tests in **SANDBOX** first.

---

## 1. How the trial works

1. User picks `trial_weekly` (₹1) in the app.
2. `create-cashfree-order` detects the AutoPay plan and calls
   `POST /pg/subscriptions` (API version `2026-01-01`) with:
   - inline `PERIODIC` plan: ₹10/month (recurring amount read from the live
     `monthly` plan config — ₹10 is the confirmed correct price — never from
     the browser),
   - `authorization_amount: 1`, `authorization_amount_refund: false`
     (₹1 is the **trial fee**, not a refundable deposit),
   - `payment_methods: ["upi"]` by default,
   - `subscription_first_charge_time` = now + 7 days.
3. Checkout uses `subscription_session_id` with
   `cashfree.subscriptionsCheckout({ subsSessionId })` (web) or the public
   `/checkout.html` bridge (native app).
4. `SUBSCRIPTION_AUTH_STATUS` (or `SUBSCRIPTION_STATUS_CHANGED`) with a
   successful authorisation activates 7 days of VIP via the hardened RPC.
5. `SUBSCRIPTION_PAYMENT_SUCCESS` extends VIP by 30 days, **idempotently** per
   `cf_payment_id` (unique row in `cashfree_subscription_charges`).
6. Cancel calls `POST /subscriptions/{id}/manage` with `action: CANCEL`. Future
   debits stop; VIP already paid for remains active until `premium_until`.

### First debit timing note

Cashfree may process the first recurring debit on **T+1 (before 9 PM auth) or
T+2 (after 9 PM auth)** rather than exactly at the requested first-charge time.
The 7-day trial window absorbs this delay, so the user still gets the full
trial. `next_schedule_date` returned by Fetch Subscription is stored as the
authoritative next charge time.

---

## 2. Cashfree Dashboard (merchant account)

1. Enable **Subscriptions / UPI AutoPay** for the merchant account. Without it,
   `POST /pg/subscriptions` will be rejected even with correct keys.
2. Whitelist the same public HTTPS origin used for orders (see
   `docs/CASHFREE_DOMAIN_SETUP.md`). Never whitelist `localhost` or
   `capacitor://localhost`.
3. Configure webhooks in **BOTH** places:
   - **Payments → Webhooks** (existing one-time orders)
   - **Subscriptions → Webhooks** (new; separate tab!)  
     Both must point to:
     `https://<project-ref>.supabase.co/functions/v1/cashfree-webhook`
4. Subscribe to these subscription events:
   - `SUBSCRIPTION_AUTH_STATUS`
   - `SUBSCRIPTION_STATUS_CHANGED` (or `SUBSCRIPTION_STATUS_CHANGE`)
   - `SUBSCRIPTION_PAYMENT_SUCCESS`
   - `SUBSCRIPTION_PAYMENT_FAILED`
   - `SUBSCRIPTION_PAYMENT_CANCELLED`
   - `SUBSCRIPTION_REFUND_STATUS`
5. Use the same webhook secret/signature settings as the payments webhook — the
   Edge Function verifies `Base64(HMAC_SHA256(timestamp + RAW_BODY, secret))`
   and rejects timestamps older than 5 minutes.

> ℹ️ Cashfree **cannot replay missed subscription webhooks**. The client calls
> `cashfree-subscription` with `action: verify` after the return redirect, and
> re-fetches the mandate from the gateway before granting VIP. This is the
> recovery path when a webhook is missed.

---

## 3. Supabase SQL — apply in this exact order

Run in **Supabase SQL Editor** (or `supabase db push` if you have the CLI):

1. `supabase/migrations/20261122_payment_security_hardening.sql`
2. `supabase/migrations/20261122_remove_legacy_activation_rpc.sql` — removes the
   old 5-argument `activate_user_subscription` that causes `PGRST203`
   ("Could not choose the best candidate function"). **Already applied on
   live — verify with the SQL checks below.**
3. `supabase/migrations/20261127_cashfree_autopay.sql` — adds:
   - `orders.is_autopay`, `cf_subscription_id`, `recurring_amount`,
     `next_charge_at`, `subscription_status`,
   - `cashfree_subscriptions`, `cashfree_subscription_charges`,
   - `trial_weekly` / `weekly` in the activation RPC whitelist,
   - `activate_cashfree_subscription_renewal` (service_role only),
   - `mark_cashfree_subscription` (service_role only).

Afterwards, verify in SQL Editor:

```sql
-- Must return exactly ONE row (the 6-arg hardened function).
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.proname = 'activate_user_subscription' AND n.nspname = 'public';

-- Must be empty for anon/authenticated.
SELECT grantee, privilege_type
FROM information_schema.role_routine_grants
WHERE routine_name = 'activate_user_subscription'
  AND specific_schema = 'public';
```

---

## 4. Deploy Edge Functions

**Live status (verified 29 Nov 2026):** all five functions below are deployed
and ACTIVE — `create-cashfree-order` v7, `verify-cashfree-order` v4,
`cashfree-webhook` v7, `cashfree-subscription` v1, `admin-manage-orders` v2.
No function is missing on live anymore.

Two follow-ups remain before AutoPay works end-to-end:

1. The deployed `create-cashfree-order` v7 is an **older build** — it does not
   yet contain the `profile_inactive` fallback present in current source.
   Redeploy from the repository HEAD:

   ```bash
   supabase functions deploy create-cashfree-order
   ```

   Verify **after redeploy** that a `trial_weekly` (₹1) order starts normally
   instead of returning 502 "Could not start AutoPay".
2. The Cashfree merchant **AutoPay/Subscriptions profile is INACTIVE**. Enable
   it in the Cashfree Dashboard (see §2); otherwise recurring mandates still
   fail with `profile_inactive` even with the new function deployed.

For a fresh project, deploy the full set:

```bash
supabase functions deploy create-cashfree-order
supabase functions deploy cashfree-webhook
supabase functions deploy cashfree-subscription
supabase functions deploy verify-cashfree-order
supabase functions deploy admin-manage-orders
```

Set Edge Function secrets (Dashboard → Edge Functions → Secrets, or CLI):

| Secret | Purpose |
| --- | --- |
| `APP_URL` | Public HTTPS app origin (return URL + CORS) |
| `ALLOWED_RETURN_ORIGINS` | Optional extra HTTPS return origins, comma-separated |
| `CASHFREE_APP_ID` | Cashfree client id (server-side only) |
| `CASHFREE_SECRET_KEY` | Cashfree secret (server-side only) |
| `CASHFREE_ENV` | `PRODUCTION` or `SANDBOX` |
| `CASHFREE_SUBSCRIPTION_PAYMENT_METHODS` | Optional; default `upi`. Allowed: `upi`, `card`, `enach` |

> Never put `CASHFREE_SECRET_KEY` in a browser `.env` file or localStorage.

---

## 5. Sandbox test checklist

1. Set `CASHFREE_ENV=SANDBOX` and sandbox keys in the Edge Function secrets.
2. Enable sandbox UPI AutoPay and configure sandbox subscription webhooks.
3. Start a `trial_weekly` checkout from the app; authorise the ₹1 mandate.
4. Confirm `cashfree_subscriptions.status = ACTIVE` and VIP `expires_at`
   ≈ now + 7 days.
5. Simulate a renewal in the Cashfree sandbox; confirm VIP extends by 30 days
   **once** and a `cashfree_subscription_charges` row exists.
6. Replay the same `SUBSCRIPTION_PAYMENT_SUCCESS` payload (valid signature +
   fresh timestamp): VIP expiry must not change (idempotency guard).
7. Cancel via `action: cancel`; confirm `status = CANCELLED`, no further debits,
   and existing VIP time is preserved.
8. Only after all of the above pass, switch secrets to production values.

---

## 6. Client API reference (`src/services/payment/cashfreeService.ts`)

| Function | Purpose |
| --- | --- |
| `initiateCashfreePayment(planId, ...)` | Creates order **or** mandate and launches checkout. Returns `isAutoPay` + `subscriptionId` for mandates. |
| `verifyCashfreeOrder(orderId)` | Fallback verification for one-time orders. |
| `verifyCashfreeSubscription(subscriptionId)` | Fallback activation for mandates. |
| `getCashfreeSubscriptionStatus(subscriptionId)` | Status + fresh `subscriptionSessionId` (sessions expire in ~2h). |
| `resumeCashfreeSubscriptionCheckout(subscriptionId, orderId?)` | Reopens mandate checkout after session expiry. |
| `cancelCashfreeSubscription(subscriptionId)` | Stops future debits. |

All subscription helpers require a signed-in user who owns the mandate; the
Edge Function checks ownership from the DB, never from request parameters.

---

## 7. Security invariants (do not remove)

- Plan id and amount come from the server whitelist / `app_settings`, never the
  browser. Unknown plan ids are rejected.
- The caller's identity comes from a verified Supabase JWT, never the body.
- Webhook signature **and** 5-minute freshness are checked before any state
  change; the gateway is re-fetched and amount/subscription id are cross-checked.
- `activate_user_subscription`, `activate_cashfree_subscription_renewal`, and
  `mark_cashfree_subscription` are `SECURITY DEFINER`, `search_path = public`,
  and granted **only** to `service_role`.
- Replay of any renewal webhook is harmless thanks to unique `cf_payment_id`.
- No payment UI grants free VIP; only server-verified gateway state does.

---

## 8. Live configuration runbook

Code defaults are deliberately fail-closed: `vip_enabled: false` and
`cashfree.enabled: false` (`premiumConfigService.ts`, migration
`20261129_payment_gateway_public_config.sql`). On live these are **overridden by
Supabase `app_settings`** — reading the code defaults alone wrongly suggests
payments are off.

Verified live values (read-only, 29 Nov 2026):

| Setting | Live value |
| --- | --- |
| `monetization_config.vip_enabled` | `true` — VIP / payment UI ON |
| `payment_gateway_config.cashfree.enabled` | `true` |
| `payment_gateway_config.cashfree.environment` | `PRODUCTION` |
| `payment_gateway_config.upi.enabled` | `false` — manual UPI QR OFF |
| `premium_plans_config.monthly.amount` | ₹10 (yearly ₹149 / lifetime ₹249 / trial ₹1 unchanged) |

Check with a read-only query against `app_settings` in the Supabase SQL Editor;
never print secret values. To change a setting, update the live DB config (admin
panel or SQL), not the code defaults — the client fetches the public config at
runtime.
