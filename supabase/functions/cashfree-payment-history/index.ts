import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

/** Paginated, ownership-scoped payment history for the signed-in student. */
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
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

  const header = req.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return json({ error: "unauthorized" }, 401);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth.user) return json({ error: "unauthorized" }, 401);

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 20), 1), 100);
  const offset = Math.max(Number(url.searchParams.get("offset") || 0), 0);
  const statusFilter = (url.searchParams.get("status") || "").trim().toUpperCase();

  let query = admin
    .from("payment_transactions")
    .select("id, order_id, cf_payment_id, amount, currency, status, payment_method, verified_at, created_at, orders!inner(user_id, plan_id, status)", { count: "exact" })
    .eq("orders.user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (statusFilter) query = query.eq("status", statusFilter);

  const { data, error, count } = await query;
  if (error) return json({ error: "history_lookup_failed" }, 500);

  return json({
    success: true,
    data: (data || []).map((txn: any) => ({
      transactionId: txn.id,
      orderId: txn.order_id,
      paymentId: txn.cf_payment_id,
      amount: txn.amount,
      currency: txn.currency,
      status: txn.status,
      paymentMethod: txn.payment_method,
      planId: txn.orders?.plan_id || null,
      verifiedAt: txn.verified_at,
      createdAt: txn.created_at,
    })),
    pagination: { limit, offset, total: count || 0 },
  });
});
