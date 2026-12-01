import { supabase } from "../../lib/supabase";
import confetti from "canvas-confetti";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { CFPaymentGateway } from "capacitor-plugin-cashfree-pg";

import {
  buildCashfreeReturnUrl,
  getCashfreeMode,
  getCheckoutBridgeUrl,
  getDirectCashfreeCheckoutUrl,
  getSubscriptionCheckoutBridgeUrl,
} from "../../config/paymentConfig";
import { 
  AdminPremiumPlan, 
  getActivePremiumPlans, 
  DEFAULT_PREMIUM_PLANS 
} from "./premiumConfigService";

export type PremiumPlan = AdminPremiumPlan;

/**
 * Returns currently active plans dynamically configured from Admin Panel / Supabase
 */
export function getPremiumPlansList(): PremiumPlan[] {
  // Never expose plans while the master VIP switch is OFF — the app is free.
  return getActivePremiumPlans();
}

export const PREMIUM_PLANS: PremiumPlan[] = getPremiumPlansList();

declare global {
  interface Window {
    Cashfree?: any;
  }
}

let cashfreeSdkPromise: Promise<any> | null = null;

/**
 * Dynamically loads the official Cashfree JS SDK V3.
 * Supports silent pre-warming so that checkout launches with zero latency.
 */
export async function loadCashfreeSdk(mode: "production" | "sandbox" = "production"): Promise<any> {
  if (typeof window === "undefined") return null;

  if (window.Cashfree) {
    return window.Cashfree({ mode });
  }

  if (cashfreeSdkPromise) {
    return cashfreeSdkPromise;
  }

  cashfreeSdkPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById("cashfree-js-sdk");
    if (existing) {
      if (window.Cashfree) return resolve(window.Cashfree({ mode }));
    }

    const script = document.createElement("script");
    script.id = "cashfree-js-sdk";
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;

    script.onload = () => {
      if (window.Cashfree) {
        resolve(window.Cashfree({ mode }));
      } else {
        reject(new Error("Cashfree SDK object not found on window"));
      }
    };

    script.onerror = () => {
      cashfreeSdkPromise = null;
      reject(new Error("Failed to load Cashfree SDK script"));
    };

    document.head.appendChild(script);
  });

  return cashfreeSdkPromise;
}

/**
 * Pre-warm Cashfree SDK in advance (e.g. on modal open) so checkout opens instantaneously.
 */
export function prewarmCashfreeSdk(mode: "production" | "sandbox" = "production"): void {
  try {
    loadCashfreeSdk(mode).catch((err) => {
      console.warn("[Cashfree] Pre-warm failed, will load on checkout:", err);
    });
  } catch {}
}

/**
 * Directly submits an HTML form to Cashfree's official hosted checkout endpoint.
 * This directly posts to Cashfree's PG checkout endpoint without relying on external CDN scripts.
 */
export function openCashfreeHostedCheckout(paymentSessionId: string, mode: "production" | "sandbox" = "production"): void {
  if (typeof document === "undefined") return;

  const checkoutUrl = mode === "sandbox"
    ? "https://sandbox.cashfree.com/pg/view/sessions/checkout"
    : "https://api.cashfree.com/pg/view/sessions/checkout";

  // Remove existing form if any
  const oldForm = document.getElementById("cf-direct-checkout-form");
  if (oldForm) {
    oldForm.remove();
  }

  const form = document.createElement("form");
  form.id = "cf-direct-checkout-form";
  form.method = "POST";
  form.action = checkoutUrl;
  form.target = "_self";
  form.style.display = "none";

  const sessionInput = document.createElement("input");
  sessionInput.type = "hidden";
  sessionInput.name = "payment_session_id";
  sessionInput.value = paymentSessionId;
  form.appendChild(sessionInput);

  document.body.appendChild(form);
  form.submit();
}

export async function openCashfreeCheckoutUrl(url: string): Promise<void> {
  if (!url) return;
  if (Capacitor.isNativePlatform()) {
    // Always use Browser plugin (Chrome Custom Tabs) on Android — never window.location.href
    // which opens inside the WebView with https://localhost/ origin that Cashfree rejects.
    try {
      await Browser.open({ url, toolbarColor: "#7045D8" });
    } catch (err) {
      console.warn("[Cashfree] Browser.open failed, trying window.open _system:", err);
      if (typeof window !== "undefined") {
        window.open(url, "_system");
      }
    }
  } else if (typeof window !== "undefined") {
    // Web mode: open in new tab
    window.open(url, "_blank") || (window.location.href = url);
  }
}

const PENDING_ORDER_STORAGE_KEY = "disha_pending_order_id";

export function savePendingOrder(orderId: string): void {
  if (typeof window !== "undefined" && orderId) {
    try {
      localStorage.setItem(PENDING_ORDER_STORAGE_KEY, orderId);
    } catch {}
  }
}

export function clearPendingOrder(): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
    } catch {}
  }
}

export function getPendingOrder(): string | null {
  if (typeof window !== "undefined") {
    try {
      return localStorage.getItem(PENDING_ORDER_STORAGE_KEY);
    } catch {}
  }
  return null;
}

export async function recoverPendingOrder(): Promise<{ success: boolean; orderId?: string }> {
  const pendingId = getPendingOrder();
  if (!pendingId) return { success: false };

  console.log("[Cashfree] Checking pending order on resume/boot:", pendingId);
  try {
    const res = await verifyCashfreeOrder(pendingId);
    if (res.success || res.isPremium) {
      clearPendingOrder();
      return { success: true, orderId: pendingId };
    }
  } catch (e) {
    console.warn("[Cashfree] Failed to auto-recover pending order:", e);
  }
  return { success: false, orderId: pendingId };
}

export interface PrewarmedPaymentSession {
  planId: string;
  orderId: string;
  paymentSessionId?: string;
  subscriptionSessionId?: string;
  subscriptionId?: string;
  isAutoPay: boolean;
  bridgeUrl: string;
  createdAt: number;
  expiresAt: number;
}

const PREWARM_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes validity
const prewarmedSessionCache = new Map<string, PrewarmedPaymentSession>();
const inFlightPrewarmMap = new Map<string, Promise<PrewarmedPaymentSession | null>>();

export function getCachedPrewarmedSession(planId: string): PrewarmedPaymentSession | null {
  const cached = prewarmedSessionCache.get(planId);
  if (!cached) return null;
  if (Date.now() > cached.expiresAt) {
    prewarmedSessionCache.delete(planId);
    return null;
  }
  return cached;
}

export function clearPrewarmedSession(planId?: string): void {
  if (planId) {
    prewarmedSessionCache.delete(planId);
    inFlightPrewarmMap.delete(planId);
  } else {
    prewarmedSessionCache.clear();
    inFlightPrewarmMap.clear();
  }
}

/**
 * Pre-warms an order session for the given plan in the background.
 * When the student taps the CTA button, the payment window opens in 0ms!
 */
export async function prewarmPaymentSession(
  planId: string,
  userProfile?: { id?: string; email?: string; name?: string; phone?: string } | null
): Promise<PrewarmedPaymentSession | null> {
  if (!planId) return null;

  // 1. If already validly cached, return immediately
  const existing = getCachedPrewarmedSession(planId);
  if (existing) {
    return existing;
  }

  // 2. If a background request is already in-flight for this plan, await the same promise
  const inFlight = inFlightPrewarmMap.get(planId);
  if (inFlight) {
    return inFlight;
  }

  // Also pre-warm the Cashfree JS SDK in parallel
  prewarmCashfreeSdk();

  const prewarmPromise = (async (): Promise<PrewarmedPaymentSession | null> => {
    try {
      const returnUrl = buildCashfreeReturnUrl();
      const { data: orderData, error: orderError } = await supabase.functions.invoke("create-cashfree-order", {
        body: { planId, returnUrl },
      });

      if (orderError || !orderData?.success) {
        console.warn("[Cashfree Prewarm] Order creation failed:", orderData?.error || orderError?.message);
        return null;
      }

      const isAutoPay = orderData.isAutoPay === true;
      const paymentSessionId = String(orderData.paymentSessionId || "");
      const subscriptionSessionId = String(orderData.subscriptionSessionId || "");
      const subscriptionId = String(orderData.subscriptionId || "");
      const orderId = String(orderData.orderId || "");
      const mode = getCashfreeMode(orderData.environment);

      if (!orderId || (isAutoPay ? (!subscriptionSessionId || !subscriptionId) : !paymentSessionId)) {
        return null;
      }

      const bridgeUrl = isAutoPay
        ? getSubscriptionCheckoutBridgeUrl(subscriptionSessionId, subscriptionId, orderId, mode)
        : getCheckoutBridgeUrl(paymentSessionId, orderId, mode);

      const session: PrewarmedPaymentSession = {
        planId,
        orderId,
        paymentSessionId: isAutoPay ? undefined : paymentSessionId,
        subscriptionSessionId: isAutoPay ? subscriptionSessionId : undefined,
        subscriptionId: isAutoPay ? subscriptionId : undefined,
        isAutoPay,
        bridgeUrl,
        createdAt: Date.now(),
        expiresAt: Date.now() + PREWARM_EXPIRY_MS,
      };

      prewarmedSessionCache.set(planId, session);
      return session;
    } catch (err) {
      console.warn("[Cashfree Prewarm] Exception during background order creation:", err);
      return null;
    } finally {
      inFlightPrewarmMap.delete(planId);
    }
  })();

  inFlightPrewarmMap.set(planId, prewarmPromise);
  return prewarmPromise;
}

/**
 * Initiates complete Cashfree checkout flow:
 * 1. Checks for a pre-warmed order session (instant launch in 0ms)
 * 2. Falls back to sequential Edge function creation if not pre-warmed
 * 3. Launches Cashfree in-app checkout via Chrome Custom Tabs on verified domain
 * 4. Automatic verification handles activation without manual verify button
 */
export async function initiateCashfreePayment(
  planId: string,
  userProfile?: { id?: string; email?: string; name?: string; phone?: string } | null,
  onStatusUpdate?: (status: "creating_order" | "ready_to_pay" | "verifying" | "success" | "failed", msg?: string) => void,
  couponCode?: string
): Promise<{
  success: boolean;
  orderId?: string;
  subscriptionId?: string;
  isAutoPay?: boolean;
  isPremium?: boolean;
  checkoutUrl?: string;
  message?: string;
  error?: string;
}> {
  try {
    // 0. Check for valid prewarmed session or an in-flight background creation (only if no coupon)
    let prewarmed = !couponCode ? getCachedPrewarmedSession(planId) : null;
    if (!couponCode && !prewarmed && inFlightPrewarmMap.has(planId)) {
      onStatusUpdate?.("creating_order", "ऑर्डर तैयार किया जा रहा है...");
      try {
        prewarmed = await inFlightPrewarmMap.get(planId)!;
      } catch {}
    }

    if (prewarmed) {
      // Consume the session from cache so subsequent retries create a fresh session
      prewarmedSessionCache.delete(planId);

      const { orderId, subscriptionId, isAutoPay, bridgeUrl } = prewarmed;
      savePendingOrder(orderId);

      onStatusUpdate?.(
        "ready_to_pay",
        isAutoPay
          ? "₹1 ट्रायल के लिए UPI AutoPay मैंडेट शुरू किया जा रहा है..."
          : "सुरक्षित वेबसाइट पेमेंट पेज खोला जा रहा है..."
      );

      console.log("[Cashfree] Instant launch via pre-warmed session:", bridgeUrl);

      try {
        if (Capacitor.isNativePlatform()) {
          await Browser.open({ url: bridgeUrl, toolbarColor: "#7045D8" });
        } else if (typeof window !== "undefined") {
          window.open(bridgeUrl, "_blank") || (window.location.href = bridgeUrl);
        }
        return { success: true, orderId, subscriptionId, isAutoPay, checkoutUrl: bridgeUrl };
      } catch (openErr: any) {
        console.warn("[Cashfree] Browser.open failed, trying _system fallback:", openErr);
        if (typeof window !== "undefined") {
          window.open(bridgeUrl, "_system");
        }
        return { success: true, orderId, subscriptionId, isAutoPay, checkoutUrl: bridgeUrl };
      }
    }

    onStatusUpdate?.("creating_order", "ऑर्डर तैयार किया जा रहा है...");

    // 1. Call create-cashfree-order Edge function.
    const returnUrl = buildCashfreeReturnUrl();

    const { data: orderData, error: orderError } = await supabase.functions.invoke("create-cashfree-order", {
      body: { 
        planId, 
        returnUrl,
        couponCode: couponCode || undefined,
      },
    });

    if (orderError || !orderData?.success) {
      let errMsg = orderData?.error || orderError?.message || "ऑर्डर बनाने में समस्या आई";
      try {
        if (orderError && "context" in orderError && (orderError as any).context) {
          const bodyJson = await (orderError as any).context.json?.();
          if (bodyJson?.error) errMsg = bodyJson.error;
        }
      } catch {}
      onStatusUpdate?.("failed", errMsg);
      return { success: false, error: errMsg };
    }

    // Handle 100% discount coupon server-side activation (₹0 payable)
    if (orderData.freeActivation === true && orderData.isPremium === true) {
      onStatusUpdate?.("verifying", "100% कूपन सत्यापित! VIP पास सक्रिय हो रहा है...");
      triggerSuccessCelebration();
      return {
        success: true,
        orderId: String(orderData.orderId || ""),
        isPremium: true,
        message: "100% कूपन द्वारा VIP पास सक्रिय हो गया!",
      };
    }

    const isAutoPay = orderData.isAutoPay === true;
    const paymentSessionId = String(orderData.paymentSessionId || "");
    const subscriptionSessionId = String(orderData.subscriptionSessionId || "");
    const subscriptionId = String(orderData.subscriptionId || "");
    const orderId = String(orderData.orderId || "");
    const mode = getCashfreeMode(orderData.environment);

    if (!orderId || (isAutoPay ? (!subscriptionSessionId || !subscriptionId) : !paymentSessionId)) {
      const errMsg = "पेमेंट सेशन तैयार नहीं हो सका। कृपया दोबारा प्रयास करें।";
      onStatusUpdate?.("failed", errMsg);
      return { success: false, error: errMsg };
    }

    // Save pending order for app resume / restart recovery
    savePendingOrder(orderId);

    onStatusUpdate?.(
      "ready_to_pay",
      isAutoPay
        ? "₹1 ट्रायल के लिए UPI AutoPay मैंडेट शुरू किया जा रहा है..."
        : "सुरक्षित वेबसाइट पेमेंट पेज खोला जा रहा है..."
    );

    // 2. Launch Cashfree hosted checkout on verified website domain (https://disha-2020.vercel.app/checkout.html)
    // Cashfree runs cleanly on the approved domain, eliminating "https://localhost/ is not enabled" errors.
    // Upon payment completion, payment-return.html automatically redirects to disha2020://payment-callback
    // which brings the user back into the app and activates VIP access.
    const bridgeUrl = isAutoPay
      ? getSubscriptionCheckoutBridgeUrl(subscriptionSessionId, subscriptionId, orderId, mode)
      : getCheckoutBridgeUrl(paymentSessionId, orderId, mode);

    console.log("[Cashfree] Opening website checkout page:", bridgeUrl);

    // Open bridge URL — MUST use Chrome Custom Tabs (Browser.open) on Android.
    // window.location.href is FORBIDDEN here: it opens inside the WebView which
    // has https://localhost/ origin, causing "Broken Link! https://localhost/ is
    // not enabled or approved" from Cashfree. Chrome Custom Tabs use the real
    // disha-2020.vercel.app domain which is whitelisted.
    try {
      if (Capacitor.isNativePlatform()) {
        // No timeout race — let Browser.open run. Chrome Custom Tabs opens async
        // in background; the promise resolves when the tab is dismissed, not when
        // it opens. A 2s race was causing false-timeouts and triggering the
        // window.location.href fallback (which breaks Cashfree).
        await Browser.open({ url: bridgeUrl, toolbarColor: "#7045D8" });
      } else if (typeof window !== "undefined") {
        // Web mode only — safe to use location.href since origin is real HTTPS.
        window.open(bridgeUrl, "_blank") || (window.location.href = bridgeUrl);
      }
      return { success: true, orderId, subscriptionId, isAutoPay, checkoutUrl: bridgeUrl };
    } catch (openErr: any) {
      console.warn("[Cashfree] Browser.open failed, trying _system fallback:", openErr);
      // Last resort: _system asks Android OS to open URL in default browser
      if (typeof window !== "undefined") {
        window.open(bridgeUrl, "_system");
      }
      return { success: true, orderId, subscriptionId, isAutoPay, checkoutUrl: bridgeUrl };
    }
  } catch (err: any) {
    console.error("[Cashfree] Payment initiation error:", err);
    onStatusUpdate?.("failed", err.message || "कुछ गड़बड़ हुई");
    return { success: false, error: err.message };
  }
}

/**
 * Verifies a completed Cashfree order and activates VIP subscription
 */
export async function verifyCashfreeOrder(
  orderId: string
): Promise<{ success: boolean; isPremium?: boolean; planId?: string; error?: string }> {
  try {
    const { data: verifyData, error: verifyError } = await supabase.functions.invoke("verify-cashfree-order", {
      body: { orderId },
    });

    if (verifyError) {
      let errMsg = verifyError.message || "भुगतान सत्यापित नहीं हो सका";
      try {
        if ("context" in verifyError && (verifyError as any).context) {
          const bodyJson = await (verifyError as any).context.json?.();
          if (bodyJson?.error) errMsg = bodyJson.error;
        }
      } catch {}
      return { success: false, error: errMsg };
    }

    if (verifyData?.success || verifyData?.isPremium) {
      triggerSuccessCelebration();
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("disha_subscription_updated", {
            detail: { isPremium: true, orderId, planId: verifyData.planId },
          })
        );
      }
      return { success: true, isPremium: true, planId: verifyData.planId };
    }

    const gwStatus = String(verifyData?.status || "").toUpperCase();
    return {
      success: false,
      error: gwStatus && gwStatus !== "ACTIVE"
        ? `भुगतान स्थिति: ${gwStatus}। यदि पैसे कट गए हैं तो 1 मिनट बाद पुनः जांचें।`
        : "भुगतान अभी पूर्ण नहीं हुआ है या लंबित है।",
    };
  } catch (err: any) {
    console.error("[Cashfree] Verification exception:", err);
    return { success: false, error: err.message };
  }
}

type SubscriptionAction = "verify" | "status" | "cancel";

/**
 * Single server-side entry point for mandate state. All actions require the
 * signed-in user to own the subscription (enforced by the Edge Function).
 */
async function callCashfreeSubscription<T = any>(
  action: SubscriptionAction,
  subscriptionId: string
): Promise<{ success: boolean; data?: T; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke("cashfree-subscription", {
      body: { action, subscriptionId },
    });
    if (error) {
      let msg = error.message || "AutoPay request failed";
      try {
        if ("context" in error && (error as any).context) {
          const bodyJson = await (error as any).context.json?.();
          if (bodyJson?.error) msg = bodyJson.error;
        }
      } catch {}
      return { success: false, error: msg };
    }
    if (data?.error) return { success: false, error: data.error };
    return { success: true, data: data as T };
  } catch (err: any) {
    return { success: false, error: err?.message || "AutoPay request failed" };
  }
}

/**
 * Fallback activation after the AutoPay return redirect. The webhook is the
 * primary path; this only re-fetches the mandate from Cashfree and activates
 * the 7-day trial if Cashfree already authorised it.
 */
export async function verifyCashfreeSubscription(
  subscriptionId: string
): Promise<{
  success: boolean;
  isPremium?: boolean;
  subscriptionId?: string;
  orderId?: string;
  error?: string;
}> {
  if (!subscriptionId || !/^[A-Za-z0-9_.-]{4,120}$/.test(subscriptionId)) {
    return { success: false, error: "अमान्य सब्सक्रिप्शन आईडी" };
  }
  const res = await callCashfreeSubscription<any>("verify", subscriptionId);
  if (!res.success || !res.data?.success) {
    return {
      success: false,
      error: res.error || res.data?.message || "AutoPay मैंडेट अभी सक्रिय नहीं हुआ है",
    };
  }

  triggerSuccessCelebration();
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("disha_subscription_updated", {
        detail: {
          isPremium: true,
          isAutoPay: true,
          subscriptionId,
          orderId: res.data.orderId,
        },
      })
    );
  }
  return {
    success: true,
    isPremium: true,
    subscriptionId,
    orderId: res.data.orderId,
  };
}

export interface CashfreeSubscriptionStatus {
  subscriptionId: string;
  gatewayStatus: string | null;
  authorizationStatus: string | null;
  recurringAmount: number;
  nextChargeAt: string | null;
  cancelledAt: string | null;
  /** Fresh session id — subscription sessions expire in about 2 hours. */
  subscriptionSessionId: string | null;
  isAuthorised: boolean;
}

export async function getCashfreeSubscriptionStatus(
  subscriptionId: string
): Promise<{ success: boolean; status?: CashfreeSubscriptionStatus; error?: string }> {
  if (!subscriptionId || !/^[A-Za-z0-9_.-]{4,120}$/.test(subscriptionId)) {
    return { success: false, error: "अमान्य सब्सक्रिप्शन आईडी" };
  }
  const res = await callCashfreeSubscription<CashfreeSubscriptionStatus>("status", subscriptionId);
  if (!res.success || !res.data) {
    return { success: false, error: res.error || "सब्सक्रिप्शन स्थिति नहीं मिली" };
  }
  return { success: true, status: res.data as CashfreeSubscriptionStatus };
}

/**
 * Cancel future debits. Already-paid VIP time is NOT revoked.
 */
export async function cancelCashfreeSubscription(
  subscriptionId: string
): Promise<{ success: boolean; alreadyCancelled?: boolean; status?: string; error?: string }> {
  if (!subscriptionId || !/^[A-Za-z0-9_.-]{4,120}$/.test(subscriptionId)) {
    return { success: false, error: "अमान्य सब्सक्रिप्शन आईडी" };
  }
  const res = await callCashfreeSubscription<any>("cancel", subscriptionId);
  if (!res.success || !res.data?.success) {
    return { success: false, error: res.error || "AutoPay रद्द नहीं हो सका" };
  }
  return {
    success: true,
    alreadyCancelled: Boolean(res.data.alreadyCancelled),
    status: res.data.status,
  };
}

/**
 * Reopen the mandate checkout when the original session has expired.
 */
export async function resumeCashfreeSubscriptionCheckout(
  subscriptionId: string,
  orderId?: string
): Promise<{ success: boolean; error?: string }> {
  const statusRes = await getCashfreeSubscriptionStatus(subscriptionId);
  const sessionId = statusRes.status?.subscriptionSessionId;
  if (!sessionId) {
    return {
      success: false,
      error: statusRes.error || "चेकआउट सेशन समाप्त हो गया। कृपया दोबारा प्रयास करें।",
    };
  }

  const mode = getCashfreeMode();
  const bridgeUrl = getSubscriptionCheckoutBridgeUrl(
    sessionId,
    subscriptionId,
    orderId || subscriptionId,
    mode
  );

  try {
    const cashfree = await loadCashfreeSdk(mode).catch(() => null);
    if (cashfree && typeof cashfree.subscriptionsCheckout === "function") {
      cashfree.subscriptionsCheckout({ subsSessionId: sessionId, redirectTarget: "_modal" });
      return { success: true };
    }
  } catch (err: any) {
    console.warn("[Cashfree] In-app resume subscription checkout failed:", err);
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await Browser.open({ url: bridgeUrl, windowName: "_blank", presentationStyle: "popover" });
      return { success: true };
    } catch (err: any) {
      if (typeof window !== "undefined") {
        window.open(bridgeUrl, "_system");
        return { success: true };
      }
      return { success: false, error: err?.message || "AutoPay खोला नहीं जा सका" };
    }
  }

  if (typeof window !== "undefined") {
    window.location.assign(bridgeUrl);
    return { success: true };
  }
  return { success: false, error: "AutoPay checkout could not be opened." };
}

/**
 * Triggers joyful celebration confetti on successful subscription.
 */
export function triggerSuccessCelebration() {
  try {
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#7045D8", "#A78BFA", "#F59E0B", "#10B981", "#FFFFFF"],
    });
  } catch {}
}
