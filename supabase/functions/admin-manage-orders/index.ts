import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

// Admin allow-list is managed from the admin panel via app_settings.key =
// 'admin_emails'. The hardcoded list below is only a bootstrap fallback used
// when that setting has never been written (old projects / fresh installs).
const FALLBACK_ADMIN_EMAILS = [
  "jagdishpaliyaljat@gmail.com",
  "jagdishpaliyaljat2003@gmail.com",
  "zdpaliyal@gmail.com",
  "kamleshchoudhary96022@gmail.com",
  "disha2020prep@gmail.com",
];

async function configuredAdminEmails(supabaseAdmin: any): Promise<Set<string>> {
  const emails = new Set(FALLBACK_ADMIN_EMAILS.map((e) => e.toLowerCase()));
  try {
    const { data } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "admin_emails")
      .maybeSingle();
    const raw: unknown = Array.isArray(data?.value)
      ? data.value
      : Array.isArray((data?.value as any)?.emails)
        ? (data.value as any).emails
        : [];
    for (const item of raw as unknown[]) {
      const email = String(item || "").trim().toLowerCase();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) emails.add(email);
    }
  } catch (err: any) {
    console.warn("[admin-manage-orders] Could not load admin_emails setting:", err?.message || err);
  }
  return emails;
}

// Public HTTPS origin for CORS. Configure via APP_URL in Supabase secrets.
const DEFAULT_ORIGIN = (() => {
  const raw = Deno.env.get("APP_URL") || Deno.env.get("NEXT_PUBLIC_APP_URL") || Deno.env.get("SITE_URL") || "";
  try {
    if (raw) {
      const value = raw.trim();
      const url = new URL(value.includes("://") ? value : `https://${value}`);
      const host = url.hostname.toLowerCase();
      if (url.protocol === "https:" && host !== "localhost" && host !== "127.0.0.1" && host !== "::1" && !host.endsWith(".localhost")) {
        return url.origin;
      }
    }
  } catch {}
  return "https://disha-2020.vercel.app";
})();

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = [DEFAULT_ORIGIN, "https://localhost", "http://localhost", "capacitor://localhost"];
  const allowOrigin = origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // ---- MANDATORY admin authentication (signed JWT only) ----
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token || token === supabaseAnonKey) {
      return new Response(JSON.stringify({ error: "Authentication required" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Session expired" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const adminEmails = await configuredAdminEmails(supabaseAdmin);
    const isAdmin =
      user.app_metadata?.role === "admin" ||
      adminEmails.has(String(user.email || "").toLowerCase());

    if (!isAdmin) {
      console.warn("[admin-manage-orders] Rejected non-admin caller");
      return new Response(JSON.stringify({ error: "Administrator access required" }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");

    // ---- Gateway credentials (strictly from Deno.env) ----
    const cashfreeAppId = (Deno.env.get("CASHFREE_APP_ID") || "").trim();
    const cashfreeSecret = (Deno.env.get("CASHFREE_SECRET_KEY") || "").trim();
    let cashfreeEnv = (Deno.env.get("CASHFREE_ENV") || "PRODUCTION").toUpperCase();
    const baseUrl = cashfreeEnv === "SANDBOX" || cashfreeEnv === "TEST"
      ? "https://sandbox.cashfree.com/pg"
      : "https://api.cashfree.com/pg";

    const json = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    // ---- LIST orders (filterable) ----
    if (action === "list") {
      const filter = String(body?.status || "pending").toLowerCase();
      const requestedLimit = Number(body?.limit);
      const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 200) : 100;

      let query = supabaseAdmin
        .from("orders")
        .select("order_id, user_id, user_email, user_name, amount, plan_id, payment_method, status, utr_number, admin_notes, cf_payment_id, created_at, paid_at")
        .order("created_at", { ascending: false })
        .limit(limit);

      if (filter === "pending") {
        query = query.in("status", ["PENDING", "PENDING_VERIFICATION"]);
      } else if (filter === "paid") {
        query = query.eq("status", "PAID");
      } else if (filter === "failed") {
        query = query.in("status", ["FAILED", "REJECTED"]);
      }

      const { data, error } = await query;

      if (error) {
        console.error("[admin-manage-orders] List failed:", error.message);
        return json({ error: "Could not load orders" }, 500);
      }

      // Fill missing student identity from profiles.
      const orders = data || [];
      const missingIds = Array.from(new Set(
        orders.filter((o: any) => !o.user_email || !o.user_name).map((o: any) => o.user_id)
      ));
      if (missingIds.length > 0) {
        const { data: profiles } = await supabaseAdmin
          .from("profiles")
          .select("id, email, display_name")
          .in("id", missingIds);
        const map = new Map((profiles || []).map((p: any) => [p.id, p]));
        for (const order of orders as any[]) {
          const p: any = map.get(order.user_id);
          if (p) {
            order.user_email = order.user_email || p.email || null;
            order.user_name = order.user_name || p.display_name || null;
          }
        }
      }

      return json({ success: true, orders });
    }

    // ---- REVENUE STATS ----
    if (action === "stats") {
      const { data, error } = await supabaseAdmin
        .from("orders")
        .select("amount, status, created_at")
        .order("created_at", { ascending: false })
        .limit(10000);

      if (error) {
        console.error("[admin-manage-orders] Stats failed:", error.message);
        return json({ error: "Could not load revenue stats" }, 500);
      }

      const rows = data || [];
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const stats = {
        totalOrders: rows.length,
        paidOrders: 0,
        pendingOrders: 0,
        failedOrders: 0,
        totalRevenue: 0,
        revenue30d: 0,
        revenueToday: 0,
      };

      for (const row of rows as any[]) {
        const amount = Number(row.amount) || 0;
        const created = new Date(row.created_at).getTime();
        if (row.status === "PAID") {
          stats.paidOrders += 1;
          stats.totalRevenue += amount;
          if (Number.isFinite(created)) {
            if (now - created <= 30 * dayMs) stats.revenue30d += amount;
            if (new Date(created).toDateString() === new Date(now).toDateString()) stats.revenueToday += amount;
          }
        } else if (row.status === "PENDING" || row.status === "PENDING_VERIFICATION") {
          stats.pendingOrders += 1;
        } else if (row.status === "FAILED" || row.status === "REJECTED") {
          stats.failedOrders += 1;
        }
      }

      // Revenue is computed ONLY from verified payment transactions, never
      // from unverified/order status alone.
      const { data: verifiedTxns } = await supabaseAdmin
        .from("payment_transactions")
        .select("amount, verified_at")
        .eq("status", "SUCCESS")
        .not("verified_at", "is", null)
        .limit(10000);
      stats.verifiedTransactions = (verifiedTxns || []).length;
      stats.totalRevenue = 0;
      stats.revenue30d = 0;
      stats.revenueToday = 0;
      for (const txn of (verifiedTxns || []) as any[]) {
        const amount = Number(txn.amount) || 0;
        const verified = new Date(txn.verified_at).getTime();
        stats.totalRevenue += amount;
        if (Number.isFinite(verified)) {
          if (now - verified <= 30 * dayMs) stats.revenue30d += amount;
          if (new Date(verified).toDateString() === new Date(now).toDateString()) stats.revenueToday += amount;
        }
      }

      stats.totalRevenue = Math.round(stats.totalRevenue * 100) / 100;
      stats.revenue30d = Math.round(stats.revenue30d * 100) / 100;
      stats.revenueToday = Math.round(stats.revenueToday * 100) / 100;

      return json({ success: true, stats });
    }

    // ---- WEBHOOK EVENT LEDGER (admin only; all writes already server-side) ----
    if (action === "list_webhook_events") {
      const requestedLimit = Number(body?.limit);
      const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 200) : 50;
      let query = supabaseAdmin
        .from("cashfree_webhook_events")
        .select("id, event_fingerprint, event_type, order_id, payment_id, processing_status, processing_error, received_at, processed_at")
        .order("received_at", { ascending: false })
        .limit(limit);
      const statusFilter = String(body?.processingStatus || "").trim();
      const orderFilter = String(body?.orderId || "").trim();
      if (statusFilter) query = query.eq("processing_status", statusFilter.toUpperCase());
      if (orderFilter) query = query.eq("order_id", orderFilter);
      const { data, error } = await query;
      if (error) return json({ error: "Could not load webhook events" }, 500);
      return json({ success: true, events: data || [] });
    }

    // ---- PAYMENT AUDIT LOG (admin only) ----
    if (action === "list_audit_logs") {
      const requestedLimit = Number(body?.limit);
      const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 200) : 50;
      let query = supabaseAdmin
        .from("payment_audit_logs")
        .select("id, event_type, order_id, user_id, previous_status, new_status, source, details, created_at")
        .order("created_at", { ascending: false })
        .limit(limit);
      for (const [key, column] of [
        ["eventType", "event_type"], ["orderId", "order_id"],
        ["userId", "user_id"], ["source", "source"],
      ] as const) {
        const value = String((body as any)?.[key] || "").trim();
        if (value) query = query.eq(column, value);
      }
      const { data, error } = await query;
      if (error) return json({ error: "Could not load audit logs" }, 500);
      return json({ success: true, logs: data || [] });
    }

    // ---- MANUAL RECONCILIATION (gateway-verified only, fully audited) ----
    if (action === "reconcile_order") {
      const targetOrderId = String(body?.orderId || "").trim();
      if (!/^[A-Za-z0-9_-]{4,80}$/.test(targetOrderId)) {
        return json({ error: "Invalid order reference" }, 400);
      }
      const { data: target, error: findErr } = await supabaseAdmin
        .from("orders")
        .select("order_id, user_id, plan_id, amount, currency, status")
        .eq("order_id", targetOrderId)
        .maybeSingle();
      if (findErr || !target) return json({ error: "Order not found" }, 404);
      if (target.status === "PAID") return json({ success: true, already_paid: true, orderId: targetOrderId });

      // Independent server-side truth from Cashfree — never trust an admin click alone.
      const gwRes = await fetch(`${baseUrl}/orders/${encodeURIComponent(targetOrderId)}`, {
        method: "GET",
        headers: {
          "x-api-version": "2025-01-01",
          "x-client-id": cashfreeAppId,
          "x-client-secret": cashfreeSecret,
        },
      });
      if (!gwRes.ok) return json({ error: "Gateway lookup failed", gatewayStatus: gwRes.status }, 502);
      const gw = await gwRes.json().catch(() => ({}));
      const gwStatus = String(gw.order_status || "").toUpperCase();

      const writeAudit = async (eventType: string, newStatus: string | null, details: unknown) => {
        await supabaseAdmin.from("payment_audit_logs").insert({
          event_type: eventType,
          order_id: targetOrderId,
          user_id: target.user_id,
          previous_status: target.status,
          new_status: newStatus,
          source: "ADMIN",
          details: { ...(details as object), reconciled_by: user.email || user.id },
        });
      };

      if (gwStatus !== "PAID") {
        await writeAudit("ADMIN_RECONCILE_NOT_PAID", gwStatus || null, { gateway_status: gwStatus });
        return json({ success: false, status: gwStatus || "PENDING", orderId: targetOrderId }, 200);
      }

      const paid = (gw.payments || []).find(
        (p: any) => String(p.payment_status).toUpperCase() === "SUCCESS" &&
          Number(p.payment_amount) >= Number(target.amount) &&
          String(p.payment_currency || target.currency).toUpperCase() === String(target.currency || "INR").toUpperCase()
      );
      if (!paid) {
        await writeAudit("ADMIN_RECONCILE_PAYMENT_MISMATCH", "PAID", { gateway_status: gwStatus });
        return json({ error: "Gateway payment does not match the stored order" }, 409);
      }

      const { error: rpcErr } = await supabaseAdmin.rpc("activate_user_subscription", {
        p_user_id: target.user_id,
        p_order_id: targetOrderId,
        p_plan_id: target.plan_id,
        p_cf_payment_id: String(paid.cf_payment_id || ""),
        p_payment_method: String(paid.payment_method || "ADMIN_RECONCILE"),
        p_paid_amount: Number(paid.payment_amount),
      });
      if (rpcErr) {
        await writeAudit("ADMIN_RECONCILE_ACTIVATION_ERROR", "PAID", { error: rpcErr.message });
        return json({ error: "Activation failed", detail: rpcErr.message }, 500);
      }
      await writeAudit("ADMIN_RECONCILE_ACTIVATED", "PAID", { cf_payment_id: paid.cf_payment_id });
      return json({ success: true, orderId: targetOrderId, status: "PAID", isPremium: true });
    }

    // ---- TEST GATEWAY CREDENTIALS ----
    if (action === "test_gateway") {
      if (!cashfreeAppId || !cashfreeSecret) {
        return json({ success: false, error: "Cashfree App ID / Secret Key is not configured." }, 400);
      }
      // Cashfree has no "list orders" endpoint. Probe a deliberately
      // non-existent order id: valid credentials get a 404 `order_not_found`,
      // invalid credentials get 401/403. This verifies the key pair without
      // creating a real order.
      const probeId = `DSH_CRED_CHECK_${Date.now()}`;
      const response = await fetch(`${baseUrl}/orders/${encodeURIComponent(probeId)}`, {
        method: "GET",
        headers: {
          "x-api-version": "2025-01-01",
          "x-client-id": cashfreeAppId,
          "x-client-secret": cashfreeSecret,
        },
      });
      const payload = await response.json().catch(() => ({}));
      const credentialsAccepted =
        response.ok ||
        response.status === 404 ||
        payload?.code === "order_not_found" ||
        payload?.type === "invalid_request_error";

      if (!credentialsAccepted) {
        return json({
          success: false,
          error: payload?.message || `Cashfree rejected the credentials (HTTP ${response.status}).`,
          environment: cashfreeEnv,
        }, 200);
      }
      return json({ success: true, environment: cashfreeEnv });
    }

    // ---- MANUAL VIP GRANT / REVOKE (full admin control) ----
    if (action === "grant_vip" || action === "revoke_vip") {
      const userId = String(body?.userId || "").trim();
      const email = String(body?.email || "").trim().toLowerCase();
      const planId = String(body?.planId || "monthly").trim();
      const requestedDays = Number(body?.days);
      const days = Number.isFinite(requestedDays) ? Math.min(Math.max(requestedDays, 1), 36500) : 30;

      let targetId = userId;
      if (!targetId && email) {
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .ilike("email", email)
          .maybeSingle();
        targetId = profile?.id || "";
      }
      if (!targetId) {
        return json({ success: false, error: "Student not found. Enter a valid user ID or email." }, 404);
      }

      if (action === "revoke_vip") {
        const { error: revokeErr } = await supabaseAdmin
          .from("profiles")
          .update({ is_premium: false, premium_plan: null, premium_until: null, updated_at: new Date().toISOString() })
          .eq("id", targetId);
        if (revokeErr) {
          console.error("[admin-manage-orders] Revoke failed:", revokeErr.message);
          return json({ success: false, error: "Could not revoke VIP access." }, 500);
        }
        await supabaseAdmin
          .from("user_subscriptions")
          .update({ status: "expired", updated_at: new Date().toISOString() })
          .eq("user_id", targetId)
          .eq("status", "active");
        return json({ success: true, userId: targetId, isPremium: false });
      }

      const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const { error: grantErr } = await supabaseAdmin
        .from("profiles")
        .update({
          is_premium: true,
          premium_plan: planId,
          premium_until: expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetId);
      if (grantErr) {
        console.error("[admin-manage-orders] Grant failed:", grantErr.message);
        return json({ success: false, error: "Could not grant VIP access." }, 500);
      }

      await supabaseAdmin.from("user_subscriptions").insert({
        user_id: targetId,
        plan_id: planId,
        order_id: null,
        status: "active",
        starts_at: new Date().toISOString(),
        expires_at: expiresAt,
      });

      return json({ success: true, userId: targetId, isPremium: true, planId, expiresAt });
    }

    if (action !== "approve" && action !== "reject") {
      return json({ error: "Invalid action" }, 400);
    }

    const orderId = String(body?.orderId || "");
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(orderId)) {
      return new Response(JSON.stringify({ error: "Invalid order reference" }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Always re-read the order server-side: never trust user/plan/amount from the browser.
    const { data: order, error: findErr } = await supabaseAdmin
      .from("orders")
      .select("order_id, user_id, plan_id, amount, status")
      .eq("order_id", orderId)
      .maybeSingle();

    if (findErr || !order) {
      return new Response(JSON.stringify({ error: "Order not found" }), {
        status: 404,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    if (!["PENDING", "PENDING_VERIFICATION"].includes(order.status)) {
      return new Response(JSON.stringify({ error: "Order is no longer pending" }), {
        status: 409,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    if (action === "approve") {
      const { error: rpcErr } = await supabaseAdmin.rpc("activate_user_subscription", {
        p_user_id: order.user_id,
        p_order_id: order.order_id,
        p_plan_id: order.plan_id,
        p_cf_payment_id: null,
        p_payment_method: "UPI_QR_MANUAL",
        p_paid_amount: Number(order.amount),
      });

      if (rpcErr) {
        console.error("[admin-manage-orders] Activation failed:", rpcErr.message);
        return new Response(JSON.stringify({ error: "Activation failed" }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
    } else {
      const { error: rejectErr } = await supabaseAdmin
        .from("orders")
        .update({ status: "REJECTED", updated_at: new Date().toISOString() })
        .eq("order_id", orderId)
        .in("status", ["PENDING", "PENDING_VERIFICATION"]);

      if (rejectErr) {
        console.error("[admin-manage-orders] Reject failed:", rejectErr.message);
        return new Response(JSON.stringify({ error: "Could not reject order" }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("[admin-manage-orders] Exception:", err?.message || err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
