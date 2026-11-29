import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

/**
 * Server-only recovery job. Authorised with a shared secret header so it can
 * be invoked by a scheduler without any student credentials.
 */
const API_VERSION = "2025-01-01";

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cashfreeBase(env: string): string {
  return env === "SANDBOX" || env === "TEST"
    ? "https://sandbox.cashfree.com/pg"
    : "https://api.cashfree.com/pg";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const secret = Deno.env.get("RECONCILE_SECRET") || "";
  const provided = req.headers.get("x-reconcile-secret") || "";
  if (!secret || !constantTimeEquals(provided, secret)) {
    return json({ error: "unauthorized" }, 401);
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const env = Deno.env.get("CASHFREE_ENV") || "PRODUCTION";
  const headers = {
    "x-client-id": Deno.env.get("CASHFREE_APP_ID")!,
    "x-client-secret": Deno.env.get("CASHFREE_SECRET_KEY")!,
    "x-api-version": API_VERSION,
  };

  const cutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data: orders, error } = await admin
    .from("orders")
    .select("order_id, user_id, plan_id, amount, currency, status, cf_order_status, created_at")
    .in("status", ["PENDING", "PENDING_VERIFICATION", "ACTIVE"])
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) return json({ error: "order_lookup_failed" }, 500);

  const result = { scanned: orders?.length || 0, paid: 0, failed: 0, active: 0, errors: 0 };

  for (const order of orders || []) {
    try {
      const res = await fetch(`${cashfreeBase(env)}/orders/${encodeURIComponent(order.order_id)}`, { headers });
      if (!res.ok) {
        result.errors++;
        continue;
      }
      const gw = await res.json();
      const gwStatus = String(gw.order_status || order.status).toUpperCase();
      await admin.from("orders").update({
        cf_order_status: gwStatus,
        updated_at: new Date().toISOString(),
      }).eq("order_id", order.order_id);

      if (gwStatus === "PAID") {
        const paid = (gw.payments || []).find(
          (p: any) => String(p.payment_status) === "SUCCESS" && Number(p.payment_amount) >= Number(order.amount)
        );
        if (paid) {
          const { error: rpcErr } = await admin.rpc("activate_user_subscription", {
            p_user_id: order.user_id,
            p_order_id: order.order_id,
            p_plan_id: order.plan_id,
            p_cf_payment_id: String(paid.cf_payment_id || ""),
            p_payment_method: String(paid.payment_method || ""),
            p_paid_amount: Number(paid.payment_amount),
          });
          if (!rpcErr) result.paid++;
          else {
            result.errors++;
            await audit(admin, order, "RECONCILE_ACTIVATION_ERROR", gwStatus, rpcErr.message);
          }
        }
      } else if (["FAILED", "EXPIRED", "CANCELLED"].includes(gwStatus)) {
        const { error: updErr } = await admin.from("orders").update({
          status: gwStatus,
          updated_at: new Date().toISOString(),
        }).eq("order_id", order.order_id).in("status", ["PENDING", "PENDING_VERIFICATION", "ACTIVE"]);
        if (!updErr) result.failed++;
        else result.errors++;
      } else {
        result.active++;
      }
    } catch (err) {
      result.errors++;
      await audit(admin, order, "RECONCILE_ERROR", null, (err as Error)?.message || String(err));
    }
  }

  return json({ success: true, ...result });
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": Deno.env.get("APP_URL") || "https://disha-2020.vercel.app",
    },
  });
}

async function audit(admin: any, order: any, eventType: string, newStatus: string | null, error: string) {
  await admin.from("payment_audit_logs").insert({
    event_type: eventType,
    order_id: order.order_id,
    user_id: order.user_id,
    previous_status: order.status,
    new_status: newStatus,
    source: "RECONCILIATION",
    details: { error, amount: order.amount },
  });
}
