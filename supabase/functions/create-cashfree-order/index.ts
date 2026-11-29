import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

// Fixed plans. Unknown ids are rejected rather than silently mapped to the
// cheapest plan (which used to grant a 10-year "lifetime" subscription).
const PLANS: Record<string, { name: string; amount: number; days: number }> = {
  trial_weekly: { name: "1 Week Trial AutoPay Pass", amount: 1.00, days: 7 },
  weekly: { name: "1 Week Trial AutoPay Pass", amount: 1.00, days: 7 },
  monthly: { name: "1 Month Pass", amount: 10.00, days: 30 },
  yearly: { name: "1 Year Super Pass", amount: 149.00, days: 365 },
  lifetime: { name: "Lifetime VIP Pass", amount: 249.00, days: 3650 },
};

// Plans that must be created as Cashfree SUBSCRIPTIONS (UPI AutoPay mandate),
// not as ordinary one-time orders.
const AUTOPAY_PLANS: Record<string, { trialDays: number; recurringPlanId: string }> = {
  trial_weekly: { trialDays: 7, recurringPlanId: "monthly" },
  weekly: { trialDays: 7, recurringPlanId: "monthly" },
};

// Public HTTPS origin registered/whitelisted with Cashfree. Configure with
// APP_URL (or NEXT_PUBLIC_APP_URL / SITE_URL) in Supabase Edge Function secrets.
// localhost/capacitor origins are NEVER accepted as return URLs.
const FALLBACK_RETURN_ORIGIN = "https://disha-2020.vercel.app";

function normalizeHttpsOrigin(raw: string | undefined | null): string {
  if (!raw || !raw.trim()) return "";
  try {
    const value = raw.trim();
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (url.protocol !== "https:") return "";
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.startsWith("::ffff:127.") || host.endsWith(".localhost") || host.startsWith("127.")) return "";
    return url.origin;
  } catch {
    return "";
  }
}

function configuredOrigins(): string[] {
  const explicit = normalizeHttpsOrigin(
    Deno.env.get("APP_URL") || Deno.env.get("NEXT_PUBLIC_APP_URL") || Deno.env.get("SITE_URL")
  );
  const fromEnv = (Deno.env.get("ALLOWED_RETURN_ORIGINS") || "")
    .split(",")
    .map((s) => normalizeHttpsOrigin(s))
    .filter(Boolean);
  return Array.from(new Set([explicit || FALLBACK_RETURN_ORIGIN, ...fromEnv]));
}

const DEFAULT_RETURN_ORIGIN = configuredOrigins()[0];

function corsHeaders(origin: string | null, allowed: string[]) {
  const allowedOrigin = origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function safeReturnUrl(requested: unknown, orderId: string, allowed: string[]): string {
  const fallback = `${DEFAULT_RETURN_ORIGIN}/?order_id=${encodeURIComponent(orderId)}`;
  if (typeof requested !== "string" || !requested.startsWith("https://")) return fallback;
  try {
    const url = new URL(requested);
    if (!allowed.includes(url.origin)) return fallback;
    url.searchParams.set("order_id", orderId);
    return url.toString();
  } catch {
    return fallback;
  }
}

function makeId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${Date.now()}_${suffix}`;
}

/** Configured payment methods for the mandate. UPI AutoPay only by default. */
function subscriptionPaymentMethods(): string[] {
  const configured = (Deno.env.get("CASHFREE_SUBSCRIPTION_PAYMENT_METHODS") || "upi")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => ["upi", "card", "enach"].includes(s));
  return configured.length ? Array.from(new Set(configured)) : ["upi"];
}

function isoAfterDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

Deno.serve(async (req: Request) => {
  const returnOrigins = configuredOrigins();
  // These localhost entries are for CORS responses ONLY (native WebView needs
  // capacitor://localhost). They are NOT in `returnOrigins`, so safeReturnUrl
  // can never emit a localhost return URL to Cashfree.
  const corsOrigins = Array.from(new Set([
    ...returnOrigins,
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
  ]));
  const cors = corsHeaders(req.headers.get("Origin"), corsOrigins);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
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

    // ---- 1. MANDATORY caller authentication (no anonymous order creation) ----
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token || token === supabaseAnonKey) {
      return new Response(JSON.stringify({ error: "Please sign in before making a payment." }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Session expired. Please sign in again." }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // ---- 2. Gateway credentials (env first, DB fallback via service role) ----
    let cashfreeAppId = Deno.env.get("CASHFREE_APP_ID") || "";
    let cashfreeSecret = Deno.env.get("CASHFREE_SECRET_KEY") || "";
    let cashfreeEnv = (Deno.env.get("CASHFREE_ENV") || "PRODUCTION").toUpperCase();

    // Always read the DB row: it carries the admin's gateway ON/OFF switch even
    // when the credentials themselves come from Edge Function secrets.
    const { data: gwRow } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "payment_gateway_config")
      .maybeSingle();

    if (gwRow?.value?.cashfree?.enabled === false) {
      return new Response(JSON.stringify({ error: "Cashfree payments are currently disabled by the admin." }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    if (gwRow?.value?.cashfree?.environment) {
      cashfreeEnv = String(gwRow.value.cashfree.environment).toUpperCase();
    }

    if (!cashfreeAppId || !cashfreeSecret) {
      cashfreeAppId = (gwRow?.value?.cashfree?.appId || "").trim();
      cashfreeSecret = (gwRow?.value?.cashfree?.secretKey || "").trim();
      if (gwRow?.value?.cashfree?.environment) {
        cashfreeEnv = String(gwRow.value.cashfree.environment).toUpperCase();
      }
    }

    if (!cashfreeAppId || !cashfreeSecret) {
      console.error("[create-cashfree-order] Gateway credentials not configured");
      return new Response(JSON.stringify({ error: "Payment gateway is not configured." }), {
        status: 500,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // ---- 3. Master VIP switch (admin panel). OFF => no payment may start. ----
    const { data: monetizationRow } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "monetization_config")
      .maybeSingle();

    if (monetizationRow?.value?.vip_enabled !== true) {
      return new Response(JSON.stringify({ error: "VIP program is currently turned off. The app is free right now." }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // ---- 4. Body: only planId and returnUrl are accepted. Identity comes from JWT. ----
    const body = await req.json().catch(() => ({}));
    const planId = typeof body?.planId === "string" ? body.planId.trim() : "";
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(planId)) {
      return new Response(JSON.stringify({ error: "Invalid subscription plan." }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // ---- 5. Authoritative plan + price from the admin panel; never from the browser ----
    const { data: configRow } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "premium_plans_config")
      .maybeSingle();

    const configuredPlans: any[] = Array.isArray(configRow?.value) ? configRow.value : [];
    const configuredPlan = configuredPlans.find((p: any) => p.id === planId);
    const fallbackPlan = PLANS[planId];

    if (!configuredPlan && !fallbackPlan) {
      return new Response(JSON.stringify({ error: "This plan is no longer available." }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    if (configuredPlan && configuredPlan.enabled === false) {
      return new Response(JSON.stringify({ error: "This plan is currently disabled." }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const configuredAmount = Number(configuredPlan?.amount);
    const hasValidConfiguredAmount =
      Number.isFinite(configuredAmount) && configuredAmount > 0 && configuredAmount < 1000000;

    const plan = {
      name: configuredPlan?.name || configuredPlan?.hindiName || fallbackPlan?.name || "Disha VIP Pass",
      amount: hasValidConfiguredAmount ? configuredAmount : (fallbackPlan?.amount || 0),
      days: Number(configuredPlan?.durationDays) > 0
        ? Number(configuredPlan.durationDays)
        : (fallbackPlan?.days || 30),
    };

    if (!(plan.amount > 0)) {
      return new Response(JSON.stringify({ error: "This plan has no valid price." }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const baseUrl = cashfreeEnv === "SANDBOX" || cashfreeEnv === "TEST"
      ? "https://sandbox.cashfree.com/pg"
      : "https://api.cashfree.com/pg";

    const customerEmail = user.email || `student_${user.id.slice(0, 8)}@disha-pyq.app`;
    const customerName = user.user_metadata?.full_name || user.user_metadata?.name || "Student Aspirant";
    const customerPhone = user.phone || "9999999999";
    const customer = {
      customer_id: user.id.substring(0, 50),
      customer_email: customerEmail,
      customer_phone: customerPhone,
      customer_name: customerName,
    };

    // ======================================================================
    // AUTOPAY BRANCH: create a Cashfree SUBSCRIPTION (UPI mandate), not an order
    // ======================================================================
    const isAutoPayPlan =
      configuredPlan?.isAutoPay === true ||
      Object.prototype.hasOwnProperty.call(AUTOPAY_PLANS, planId);

    if (isAutoPayPlan) {
      const autopay = {
        trialDays: plan.days,
        recurringPlanId: configuredPlan?.recurringPlanId || AUTOPAY_PLANS[planId]?.recurringPlanId || "monthly",
      };
      const recurringPlan = configuredPlans.find((p: any) => p.id === autopay.recurringPlanId);
      const recurringAmount = Number(recurringPlan?.amount) > 0
        ? Number(recurringPlan.amount)
        : (PLANS[autopay.recurringPlanId]?.amount || plan.amount);

      const subscriptionId = makeId("DTSUB");          // merchant-generated id
      const orderId = subscriptionId;                 // 1:1 with the mandate order
      const returnUrl = new URL(safeReturnUrl(body?.returnUrl, orderId, returnOrigins));
      returnUrl.searchParams.set("subscription_id", subscriptionId);
      returnUrl.searchParams.set("autopay", "1");

      const subscriptionPayload = {
        subscription_id: subscriptionId,
        customer_details: customer,
        plan_details: {
          plan_name: "Disha PYQ VIP Monthly AutoPay",
          plan_type: "PERIODIC",
          plan_amount: recurringAmount,
          plan_max_amount: recurringAmount,
          plan_max_cycles: 24,
          plan_intervals: 1,
          plan_interval_type: "MONTH",
          plan_currency: "INR",
          plan_note: `Disha PYQ ${plan.name} -> monthly recurring`,
        },
        authorization_details: {
          // ₹1 is charged immediately as the 7-day trial fee and is NOT refunded.
          authorization_amount: plan.amount,
          authorization_amount_refund: false,
          payment_methods: subscriptionPaymentMethods(),
        },
        // Trial ends here; the first ₹49 debit is scheduled after 7 days.
        subscription_first_charge_time: isoAfterDays(autopay.trialDays),
        subscription_expiry_time: isoAfterDays(365),
        subscription_meta: {
          return_url: returnUrl.toString(),
          notification_channel: ["EMAIL"],
        },
        subscription_note: `Disha PYQ ${plan.name}`,
        subscription_tags: {
          plan_id: planId,
          user_id: user.id.substring(0, 50),
          order_id: orderId,
        },
      };

      const cfResponse = await fetch(`${baseUrl}/subscriptions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-version": "2026-01-01",
          "x-client-id": cashfreeAppId,
          "x-client-secret": cashfreeSecret,
          "x-idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify(subscriptionPayload),
      });
      const cfData = await cfResponse.json().catch(() => ({}));

      if (!cfResponse.ok || !cfData.subscription_session_id || !cfData.cf_subscription_id) {
        const cfMsg = String(cfData?.message || cfData?.code || "");
        console.error("[create-cashfree-order] Cashfree rejected subscription:",
          cfResponse.status, cfMsg, JSON.stringify(cfData));

        // If Cashfree Subscriptions/AutoPay is not yet activated on this merchant
        // profile ("Profile is inactive"), fall back to a standard one-time PG
        // order for the trial amount so students can still pay & unlock the trial.
        const isProfileInactive =
          cfResponse.status === 400 ||
          cfResponse.status === 403 ||
          /inactive|not\s*enabled|not\s*active|subscription/i.test(cfMsg);

        if (!isProfileInactive) {
          return new Response(JSON.stringify({ error: "Could not start AutoPay. Please try again." }), {
            status: 502,
            headers: { ...cors, "Content-Type": "application/json" },
          });
        }
        console.warn("[create-cashfree-order] Falling back to one-time PG order for plan:", planId);
      } else {

      const firstChargeAt = cfData.subscription_first_charge_time
        ? new Date(cfData.subscription_first_charge_time).toISOString()
        : isoAfterDays(autopay.trialDays);

      // Persist BEFORE handing the session to the browser.
      const { error: orderErr } = await supabaseAdmin.from("orders").insert({
        order_id: orderId,
        user_id: user.id,
        amount: plan.amount,                 // ₹1 trial authorisation charge
        currency: "INR",
        plan_id: planId,
        status: "PENDING",
        payment_session_id: cfData.subscription_session_id,
        is_autopay: true,
        cf_subscription_id: String(cfData.cf_subscription_id),
        recurring_amount: recurringAmount,
        next_charge_at: firstChargeAt,
        subscription_status: cfData.subscription_status || "INITIALIZED",
      });

      if (orderErr) {
        console.error("[create-cashfree-order] Failed to persist subscription order:", orderErr.message);
        return new Response(JSON.stringify({ error: "Could not record your AutoPay. Please try again." }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      const { error: subErr } = await supabaseAdmin.from("cashfree_subscriptions").insert({
        subscription_id: subscriptionId,
        cf_subscription_id: String(cfData.cf_subscription_id),
        user_id: user.id,
        order_id: orderId,
        plan_id: planId,
        recurring_amount: recurringAmount,
        trial_days: autopay.trialDays,
        status: cfData.subscription_status || "INITIALIZED",
        authorization_status: cfData.authorization_details?.authorization_status || "INITIALIZED",
        next_charge_at: firstChargeAt,
      });

      if (subErr) {
        console.error("[create-cashfree-order] Failed to persist subscription state:", subErr.message);
        return new Response(JSON.stringify({ error: "Could not record your AutoPay. Please try again." }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          isAutoPay: true,
          orderId,
          subscriptionId,
          subscriptionSessionId: cfData.subscription_session_id,
          // Alias so generic checkout launchers keep working.
          paymentSessionId: cfData.subscription_session_id,
          amount: plan.amount,
          recurringAmount,
          trialDays: autopay.trialDays,
          planId,
          planName: plan.name,
          environment: cashfreeEnv,
          appId: cashfreeAppId,
        }),
        { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
      );
      }
    }

    // ======================================================================
    // NORMAL ONE-TIME ORDER BRANCH (unchanged behaviour)
    // ======================================================================
    const orderId = makeId("DPYQ");

    const orderPayload = {
      order_id: orderId,
      order_amount: plan.amount,
      order_currency: "INR",
      customer_details: customer,
      order_meta: {
        return_url: safeReturnUrl(body?.returnUrl, orderId, returnOrigins),
        notify_url: `${supabaseUrl}/functions/v1/cashfree-webhook`,
      },
      order_note: `Disha PYQ - ${plan.name}`,
      order_tags: { plan_id: planId, user_id: user.id },
    };

    const cfResponse = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": "2023-08-01",
        "x-client-id": cashfreeAppId,
        "x-client-secret": cashfreeSecret,
      },
      body: JSON.stringify(orderPayload),
    });
    const cfData = await cfResponse.json().catch(() => ({}));

    if (!cfResponse.ok || !cfData.payment_session_id) {
      console.error("[create-cashfree-order] Cashfree rejected order:", cfResponse.status, cfData?.message || cfData?.code);
      return new Response(JSON.stringify({ error: "Could not start payment. Please try again." }), {
        status: 502,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const { error: dbError } = await supabaseAdmin.from("orders").insert({
      order_id: orderId,
      user_id: user.id,
      amount: plan.amount,
      currency: "INR",
      plan_id: planId,
      status: "PENDING",
      payment_session_id: cfData.payment_session_id,
    });

    if (dbError) {
      console.error("[create-cashfree-order] Failed to persist order:", dbError.message);
      return new Response(JSON.stringify({ error: "Could not record your order. Please try again." }), {
        status: 500,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        isAutoPay: false,
        orderId,
        paymentSessionId: cfData.payment_session_id,
        amount: plan.amount,
        currency: "INR",
        planId,
        planName: plan.name,
        environment: cashfreeEnv,
        // Public app id only (no secret) — needed by native Capacitor SDK
        appId: cashfreeAppId,
        customerName: customer.customer_name,
        customerEmail: customer.customer_email,
        customerPhone: customer.customer_phone,
      }),
      { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    console.error("[create-cashfree-order] Exception:", err?.message || err);
    return new Response(JSON.stringify({ error: "Internal server error." }), {
      status: 500,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
