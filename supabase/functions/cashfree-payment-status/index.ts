import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

/** Trusted current payment state for one of the signed-in user's orders. */
const API_VERSION = "2025-01-01";
const ORIGIN = Deno.env.get("APP_URL") || "https://disha-2020.vercel.app";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": ORIGIN,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Vary": "Origin",
    },
  });
}

function cashfreeBase(env: string): string {
  return env === "SANDBOX" || env === "TEST"
    ? "https://sandbox.cashfree.com/pg"
    : "https://api.cashfree.com/pg";
}

async function authenticatedUser(req: Request) {
  const header = req.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const { data, error } = await admin.auth.getUser(token);
  return error || !data.user ? null : data.user;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const user = await authenticatedUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);

  const url = new URL(req.url);
  const orderId = (url.searchParams.get("order_id") || "").trim();
  if (!orderId) return json({ error: "order_id_required" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const { data: order, error: orderErr } = await admin
    .from("orders")
    .select("id, order_id, user_id, plan_id, amount, currency, status, cf_order_status, cf_payment_id, payment_method, payment_session_id, paid_at, created_at, expires_at")
    .eq("order_id", orderId)
    .maybeSingle();
  if (orderErr) return json({ error: "order_lookup_failed" }, 500);
  if (!order || order.user_id !== user.id) return json({ error: "order_not_found" }, 404);

  const { data: subscription } = await admin
    .from("user_subscriptions")
    .select("status, starts_at, expires_at, plan_id")
    .eq("order_id", orderId)
    .maybeSingle();
  const { data: profile } = await admin
    .from("profiles")
    .select("is_premium, premium_plan, premium_until, vip_expiry")
    .eq("id", user.id)
    .maybeSingle();

  const state = {
    success: true,
    orderId: order.order_id,
    status: order.status,
    gatewayStatus: order.cf_order_status,
    amount: order.amount,
    currency: order.currency,
    planId: order.plan_id,
    paidAt: order.paid_at,
    expiresAt: order.expires_at,
    isPremium: Boolean(profile?.is_premium),
    subscription: subscription
      ? { status: subscription.status, startsAt: subscription.starts_at, expiresAt: subscription.expires_at, planId: subscription.plan_id }
      : null,
    reconciled: false,
  };

  // Already settled locally — no gateway call needed.
  if (order.status === "PAID") return json(state);

  // Pending/active order: ask Cashfree for the authoritative state.
  try {
    const env = Deno.env.get("CASHFREE_ENV") || "PRODUCTION";
    const appId = Deno.env.get("CASHFREE_APP_ID")!;
    const secret = Deno.env.get("CASHFREE_SECRET_KEY")!;
    const res = await fetch(`${cashfreeBase(env)}/orders/${encodeURIComponent(orderId)}`, {
      headers: {
        "x-client-id": appId,
        "x-client-secret": secret,
        "x-api-version": API_VERSION,
      },
    });
    if (res.ok) {
      const gw = await res.json();
      const gwStatus = String(gw.order_status || "");
      await admin.from("orders").update({ cf_order_status: gwStatus, updated_at: new Date().toISOString() }).eq("order_id", orderId);
      state.gatewayStatus = gwStatus;

      const paidPayment = (gw.payments || []).find(
        (p: any) => String(p.payment_status) === "SUCCESS" &&
          Number(p.payment_amount) >= Number(order.amount)
      );
      if (gwStatus === "PAID" && paidPayment) {
        const { error: rpcErr } = await admin.rpc("activate_user_subscription", {
          p_user_id: user.id,
          p_order_id: orderId,
          p_plan_id: order.plan_id,
          p_cf_payment_id: String(paidPayment.cf_payment_id || ""),
          p_payment_method: String(paidPayment.payment_method || ""),
          p_paid_amount: Number(paidPayment.payment_amount),
        });
        if (!rpcErr) {
          state.status = "PAID";
          state.isPremium = true;
          state.reconciled = true;
          state.paidAt = new Date().toISOString();
        }
      }
    }
  } catch (err) {
    console.error("[payment-status] reconciliation error:", (err as Error)?.message || err);
  }

  return json(state);
});
