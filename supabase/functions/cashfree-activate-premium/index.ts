import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

/**
 * Atomic Premium activation. Never trusts a client payment claim: the order
 * and its payment are re-fetched from Cashfree before the RPC runs.
 */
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const header = req.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return json({ error: "unauthorized" }, 401);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth.user) return json({ error: "unauthorized" }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: "invalid_body" }, 400); }
  const orderId = String(body.order_id || "").trim();
  if (!orderId) return json({ error: "order_id_required" }, 400);

  const { data: order } = await admin
    .from("orders")
    .select("order_id, user_id, plan_id, amount, currency, status")
    .eq("order_id", orderId)
    .maybeSingle();
  if (!order || order.user_id !== auth.user.id) return json({ error: "order_not_found" }, 404);
  if (order.status === "PAID") return json({ success: true, already_active: true, orderId });

  const env = Deno.env.get("CASHFREE_ENV") || "PRODUCTION";
  const base = env === "SANDBOX" || env === "TEST"
    ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const res = await fetch(`${base}/orders/${encodeURIComponent(orderId)}`, {
    headers: {
      "x-client-id": Deno.env.get("CASHFREE_APP_ID")!,
      "x-client-secret": Deno.env.get("CASHFREE_SECRET_KEY")!,
      "x-api-version": API_VERSION,
    },
  });
  if (!res.ok) return json({ error: "gateway_lookup_failed", gatewayStatus: res.status }, 502);
  const gw = await res.json();
  if (String(gw.order_status) !== "PAID") {
    return json({ success: false, status: String(gw.order_status || "PENDING"), orderId }, 200);
  }

  const paid = (gw.payments || []).find(
    (p: any) => String(p.payment_status) === "SUCCESS" && Number(p.payment_amount) >= Number(order.amount)
  );
  if (!paid || String(paid.currency || order.currency) !== String(order.currency)) {
    return json({ error: "payment_mismatch", orderId }, 409);
  }

  const { error: rpcErr } = await admin.rpc("activate_user_subscription", {
    p_user_id: auth.user.id,
    p_order_id: orderId,
    p_plan_id: order.plan_id,
    p_cf_payment_id: String(paid.cf_payment_id || ""),
    p_payment_method: String(paid.payment_method || ""),
    p_paid_amount: Number(paid.payment_amount),
  });
  if (rpcErr) return json({ error: "activation_failed", detail: rpcErr.message }, 500);

  const { data: subscription } = await admin
    .from("user_subscriptions")
    .select("status, expires_at, plan_id")
    .eq("order_id", orderId)
    .maybeSingle();

  return json({
    success: true,
    orderId,
    isPremium: true,
    subscription: subscription
      ? { status: subscription.status, expiresAt: subscription.expires_at, planId: subscription.plan_id }
      : null,
  });
});
