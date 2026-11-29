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
  try {
    if (Capacitor.isNativePlatform()) {
      // Keep the native handoff clean: a full-screen Custom Tab slides in over
      // the plans screen and slides back out when the payment is finished.
      await Browser.open({ url, toolbarColor: "#7045D8" });
      return;
    }
  } catch (err) {
    console.warn("[Cashfree] In-app checkout reopen failed:", err);
  }
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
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

/**
 * Initiates complete Cashfree checkout flow:
 * 1. Calls Edge function to create order & get paymentSessionId
 * 2. Launches Cashfree in-app checkout (Android Native SDK or Web Modal)
 * 3. Automatic verification handles activation without manual verify button
 */
export async function initiateCashfreePayment(
  planId: string,
  userProfile?: { id?: string; email?: string; name?: string; phone?: string } | null,
  onStatusUpdate?: (status: "creating_order" | "ready_to_pay" | "verifying" | "success" | "failed", msg?: string) => void
): Promise<{
  success: boolean;
  orderId?: string;
  subscriptionId?: string;
  isAutoPay?: boolean;
  isPremium?: boolean;
  checkoutUrl?: string;
  error?: string;
}> {
  try {
    onStatusUpdate?.("creating_order", "ऑर्डर तैयार किया जा रहा है...");

    // 1. Call create-cashfree-order Edge function.
    const returnUrl = buildCashfreeReturnUrl();

    const { data: orderData, error: orderError } = await supabase.functions.invoke("create-cashfree-order", {
      body: { 
        planId, 
        returnUrl,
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
        : "सुरक्षित इन-ऐप पेमेंट विंडो खुल रही है..."
    );

    // 2. Launch Cashfree native Android checkout or in-app Web SDK modal.
    try {
      // 2A. On native Android: Use official Cashfree native Android Capacitor plugin!
      // This uses CFPaymentGatewayService directly with native activities, avoiding all
      // "https://localhost/ is not enabled or approved" domain whitelisting errors.
      if (Capacitor.isNativePlatform() && CFPaymentGateway) {
        const envString = mode === "sandbox" ? "SANDBOX" : "PRODUCTION";
        const themeConfig = {
          navigationBarBackgroundColor: "#7045D8",
          navigationBarTextColor: "#FFFFFF",
        };

        if (isAutoPay && subscriptionSessionId) {
          onStatusUpdate?.("ready_to_pay", "सुरक्षित UPI AutoPay विंडो खुल रही है...");
          const res = await CFPaymentGateway.doSubscriptionPayment({
            session: {
              environment: envString,
              subscription_id: subscriptionId,
              subscription_session_id: subscriptionSessionId,
            },
            theme: themeConfig,
          } as any);

          if (res?.error) {
            console.warn("[Cashfree Native] Subscription error/cancel:", res.error);
          }
          return { success: true, orderId, subscriptionId, isAutoPay };
        } else if (paymentSessionId) {
          onStatusUpdate?.("ready_to_pay", "सुरक्षित Cashfree पेमेंट विंडो खुल रही है...");
          const res = await CFPaymentGateway.doWebCheckoutPayment({
            session: {
              environment: envString,
              orderID: orderId,
              payment_session_id: paymentSessionId,
            },
            theme: themeConfig,
          } as any);

          if (res?.error) {
            console.warn("[Cashfree Native] Checkout error/cancel:", res.error);
          }
          return { success: true, orderId, isAutoPay };
        }
      }

      // 2B. On Web browser: Load Cashfree JS SDK V3 modal
      const cashfree = await loadCashfreeSdk(mode).catch((err) => {
        console.warn("[Cashfree] Failed to load Cashfree SDK script:", err);
        return null;
      });

      if (cashfree) {
        if (isAutoPay && typeof cashfree.subscriptionsCheckout === "function") {
          onStatusUpdate?.("ready_to_pay", "सुरक्षित UPI AutoPay विंडो खुल रही है...");
          cashfree.subscriptionsCheckout({
            subsSessionId: subscriptionSessionId,
            redirectTarget: "_modal",
          });
          return { success: true, orderId, subscriptionId, isAutoPay };
        }

        if (!isAutoPay && typeof cashfree.checkout === "function") {
          onStatusUpdate?.("ready_to_pay", "सुरक्षित Cashfree पेमेंट विंडो खुल रही है...");
          cashfree.checkout({
            paymentSessionId,
            redirectTarget: "_modal",
          });
          return { success: true, orderId, isAutoPay };
        }
      }

      // 2C. Fallback: Hosted checkout bridge on verified public domain
      const fallbackUrl = isAutoPay
        ? getSubscriptionCheckoutBridgeUrl(subscriptionSessionId, subscriptionId, orderId, mode)
        : getDirectCashfreeCheckoutUrl(paymentSessionId, mode);

      if (Capacitor.isNativePlatform()) {
        await Browser.open({ url: fallbackUrl, toolbarColor: "#7045D8" });
      } else {
        window.location.href = fallbackUrl;
      }
      return { success: true, orderId, subscriptionId, isAutoPay, checkoutUrl: fallbackUrl };
    } catch (sdkErr: any) {
      console.warn("[Cashfree] In-app checkout error:", sdkErr);
    }

    return { success: true, orderId, isAutoPay };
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
