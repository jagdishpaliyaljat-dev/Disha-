import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const FALLBACK_ADMIN_EMAILS = [
  "jagdishpaliyaljat@gmail.com",
  "jagdishpaliyaljat2003@gmail.com",
  "zdpaliyal@gmail.com",
  "kamleshchoudhary96022@gmail.com",
  "disha2020prep@gmail.com",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function mapAdMobFormat(rawFormat: string): string {
  const upper = String(rawFormat || "").toUpperCase();
  if (upper.includes("BANNER")) return "banner";
  if (upper.includes("INTERSTITIAL")) return "interstitial";
  if (upper.includes("REWARDED")) return "rewarded";
  if (upper.includes("APP_OPEN")) return "app_open";
  if (upper.includes("NATIVE")) return "native";
  return "banner";
}

Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Server configuration incomplete" }),
        { status: 500, headers: { ...cors, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization") || "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized" }),
        { status: 401, headers: { ...cors, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Check admin role or allowlisted admin email
    const { data: profile } = await supabaseAdmin
      .from("user_profiles")
      .select("role, is_super_admin")
      .eq("id", user.id)
      .maybeSingle();

    const userEmail = (user.email || "").toLowerCase();
    const isAdminEmail = FALLBACK_ADMIN_EMAILS.includes(userEmail);
    const role = String(profile?.role || "").toLowerCase();
    const isAuthorized =
      isAdminEmail ||
      profile?.is_super_admin === true ||
      ["admin", "super_admin", "monetization_manager"].includes(role);

    if (!isAuthorized) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Forbidden: AdMob reporting sync requires Admin or Monetization Manager privileges.",
        }),
        { status: 403, headers: { ...cors, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const action = body?.action || "sync_google_admob_api";

    // ACTION 1: Official Google AdMob Network Report API Sync
    if (action === "sync_google_admob_api") {
      const pubId = Deno.env.get("ADMOB_PUBLISHER_ID");
      const clientId = Deno.env.get("ADMOB_CLIENT_ID");
      const clientSecret = Deno.env.get("ADMOB_CLIENT_SECRET");
      const refreshToken = Deno.env.get("ADMOB_REFRESH_TOKEN");

      if (!pubId || !clientId || !clientSecret || !refreshToken) {
        return new Response(
          JSON.stringify({
            success: false,
            code: "ADMOB_CREDENTIALS_NOT_CONFIGURED",
            error:
              "Official AdMob API credentials (ADMOB_PUBLISHER_ID, ADMOB_CLIENT_ID, ADMOB_CLIENT_SECRET, ADMOB_REFRESH_TOKEN) are not set in Supabase Secrets. Use CSV Report Import instead.",
          }),
          { status: 200, headers: { ...cors, "Content-Type": "application/json" } }
        );
      }

      // Exchange refresh token for access token server-side
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        return new Response(
          JSON.stringify({
            success: false,
            error: tokenJson.error_description || "Google OAuth token exchange failed",
          }),
          { status: 400, headers: { ...cors, "Content-Type": "application/json" } }
        );
      }

      const days = Math.min(30, Math.max(1, Number(body?.days || 7)));
      const endDate = new Date();
      const startDate = new Date(Date.now() - days * 86400000);

      const reportRes = await fetch(
        `https://admob.googleapis.com/v1/accounts/${pubId}/networkReport:generate`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenJson.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            reportSpec: {
              dateRange: {
                startDate: {
                  year: startDate.getUTCFullYear(),
                  month: startDate.getUTCMonth() + 1,
                  day: startDate.getUTCDate(),
                },
                endDate: {
                  year: endDate.getUTCFullYear(),
                  month: endDate.getUTCMonth() + 1,
                  day: endDate.getUTCDate(),
                },
              },
              dimensions: ["DATE", "FORMAT", "AD_UNIT"],
              metrics: [
                "IMPRESSIONS",
                "CLICKS",
                "ESTIMATED_EARNINGS",
                "MATCH_RATE",
                "SHOW_RATE",
              ],
            },
          }),
        }
      );

      const reportLines = await reportRes.json();
      if (!reportRes.ok) {
        return new Response(
          JSON.stringify({
            success: false,
            error: reportLines?.error?.message || "AdMob Reporting API returned an error",
          }),
          { status: 400, headers: { ...cors, "Content-Type": "application/json" } }
        );
      }

      const forexRate = Number(body?.usdToInrRate || 86.0);
      const rowsToUpsert: any[] = [];

      for (const entry of Array.isArray(reportLines) ? reportLines : []) {
        if (!entry.row) continue;
        const dims = entry.row.dimensionValues || {};
        const mets = entry.row.metricValues || {};

        const rawDate = String(dims.DATE?.value || "");
        if (rawDate.length !== 8) continue;
        const isoDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;

        const adFormat = mapAdMobFormat(dims.FORMAT?.value || "");
        const adUnitId = String(dims.AD_UNIT?.value || "default");
        const impressions = Number(mets.IMPRESSIONS?.integerValue || 0);
        const clicks = Number(mets.CLICKS?.integerValue || 0);
        const earningsMicros = Number(mets.ESTIMATED_EARNINGS?.microsValue || 0);
        const usd = earningsMicros / 1_000_000;
        const inr = usd * forexRate;
        const matchRate = Number(mets.MATCH_RATE?.doubleValue || 0) * 100;
        const showRate = Number(mets.SHOW_RATE?.doubleValue || 0) * 100;

        rowsToUpsert.push({
          metric_date: isoDate,
          ad_format: adFormat,
          ad_unit_id: adUnitId,
          screen_id: "all",
          impressions,
          clicks,
          estimated_revenue_usd: Number(usd.toFixed(4)),
          estimated_revenue_inr: Number(inr.toFixed(2)),
          match_rate: Number(matchRate.toFixed(2)),
          show_rate: Number(showRate.toFixed(2)),
          data_source: "admob_api",
        });
      }

      if (rowsToUpsert.length > 0) {
        const { error: upsertErr } = await supabaseAdmin
          .from("admob_daily_metrics")
          .upsert(rowsToUpsert, { onConflict: "metric_date,ad_format,screen_id,ad_unit_id" });
        if (upsertErr) throw upsertErr;
      }

      return new Response(
        JSON.stringify({ success: true, importedCount: rowsToUpsert.length }),
        { status: 200, headers: { ...cors, "Content-Type": "application/json" } }
      );
    }

    // ACTION 2: Import Official AdMob Console CSV Report Rows
    if (action === "import_admob_csv") {
      const rows = Array.isArray(body?.rows) ? body.rows : [];
      if (rows.length === 0) {
        return new Response(
          JSON.stringify({ success: false, error: "No valid metric rows supplied" }),
          { status: 400, headers: { ...cors, "Content-Type": "application/json" } }
        );
      }

      const cleaned = rows
        .filter((r: any) => r?.metricDate && /^\d{4}-\d{2}-\d{2}$/.test(r.metricDate))
        .map((r: any) => ({
          metric_date: r.metricDate,
          ad_format: mapAdMobFormat(r.adFormat || "banner"),
          ad_unit_id: String(r.adUnitId || "default"),
          screen_id: String(r.screenId || "all"),
          impressions: Math.max(0, Math.round(Number(r.impressions || 0))),
          clicks: Math.max(0, Math.round(Number(r.clicks || 0))),
          estimated_revenue_usd: Math.max(0, Number(r.estimatedRevenueUsd || 0)),
          estimated_revenue_inr: Math.max(
            0,
            Number(r.estimatedRevenueInr || Number(r.estimatedRevenueUsd || 0) * 86.0)
          ),
          match_rate: Math.min(100, Math.max(0, Number(r.matchRate || 0))),
          show_rate: Math.min(100, Math.max(0, Number(r.showRate || 0))),
          data_source: "admob_csv",
        }));

      if (cleaned.length > 0) {
        const { error: upErr } = await supabaseAdmin
          .from("admob_daily_metrics")
          .upsert(cleaned, { onConflict: "metric_date,ad_format,screen_id,ad_unit_id" });
        if (upErr) throw upErr;

        await supabaseAdmin.from("plan_audit_logs").insert({
          entity_type: "admob_reporting",
          entity_id: "csv_import",
          action: "IMPORT_METRICS",
          changed_by: user.email || user.id,
          details: { row_count: cleaned.length },
        });
      }

      return new Response(
        JSON.stringify({ success: true, importedCount: cleaned.length }),
        { status: 200, headers: { ...cors, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ success: false, error: "Unsupported action" }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || "Internal error" }),
      { status: 500, headers: { ...getCorsHeaders(req), "Content-Type": "application/json" } }
    );
  }
});
