import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Check,
  Loader2,
  RefreshCw,
  AlertTriangle,
  QrCode,
  Copy,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Zap,
  Lock,
  Crown,
  Sparkles,
  Tag,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { UserProfile } from "../../types";
import { supabase } from "../../lib/supabase";
import { triggerHaptic, playClickSound } from "../../utils/audioFeedback";
import { validateCouponCode } from "../../services/payment/couponService";
import { CouponValidationResult } from "../../types/monetization";
import {
  AdminPremiumPlan,
  PaymentGatewayConfig,
  getActivePremiumPlans,
  getLocalPremiumPlans,
  DEFAULT_PREMIUM_PLANS,
  fetchPremiumConfigFromCloud,
  fetchPaymentGatewayConfigFromCloud,
  formatPlanSubtitle,
  getRecommendedPlan,
} from "../../services/payment/premiumConfigService";
import {
  fetchSubscriptionPlans,
  getLocalSubscriptionPlans,
} from "../../services/payment/planManagementService";
import type { SubscriptionPlan } from "../../types/planManagement";
import {
  initiateCashfreePayment,
  openCashfreeCheckoutUrl,
  verifyCashfreeOrder,
  verifyCashfreeSubscription,
  triggerSuccessCelebration,
  prewarmCashfreeSdk,
  prewarmPaymentSession,
  getCachedPrewarmedSession,
} from "../../services/payment/cashfreeService";
import { usePremium } from "../../hooks/usePremium";
import { syncEntitlementSnapshotFromServer } from "../../services/payment/featureAccessService";
import {
  generateUpiDeepLink,
  generateUpiQrUrl,
  submitStudentUpiPayment,
} from "../../services/payment/upiPaymentService";

export interface PremiumUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserProfile | null;
  featureTrigger?:
    | "ai_tutor"
    | "mock_tests"
    | "profile"
    | "general"
    | "pdf_export"
    | "live_battle"
    | "mistake_bank"
    | "state_merit_rank";
  onSuccess?: () => void;
  onOpenLogin?: () => void;
}

type FlowStatus =
  | "idle"
  | "creating_order"
  | "ready_to_pay"
  | "verifying"
  | "awaiting_utr"
  | "submitted"
  | "success"
  | "failed";

const WHAT_IS_INCLUDED = [
  "20,000+ Previous Year Questions with full solutions",
  "100% Ad-Free uninterrupted study experience",
  "Disha AI Tutor 24×7 instant doubt resolution",
  "Live 1v1 Battle, Mock Tests & State Merit Rank",
  "Unlimited PDF question papers export & offline save",
];

function normalizePaidPlans(raw: Array<AdminPremiumPlan | SubscriptionPlan | any>): AdminPremiumPlan[] {
  return (raw || [])
    .filter(
      (p) =>
        p &&
        p.enabled !== false &&
        p.isActive !== false &&
        !p.isArchived &&
        p.type !== "free" &&
        p.id !== "free" &&
        Number(p.amount) > 0
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
      hindiName: p.hindiName || p.name,
      amount: Number(p.amount),
      originalAmount: p.originalAmount !== undefined ? Number(p.originalAmount) : undefined,
      durationDays: Number(p.durationDays ?? 30),
      duration: p.duration || (Number(p.durationDays ?? 30) >= 3650 ? "Lifetime" : `${Number(p.durationDays ?? 30)} Days`),
      isAutoPay: Boolean(p.isAutoPay ?? p.isAutopay),
      isPopular: Boolean(p.isPopular),
      enabled: p.isActive !== undefined ? Boolean(p.isActive) && !p.isArchived : p.enabled !== false,
      tag: p.tag,
      features: Array.isArray(p.features) ? p.features : (Array.isArray(p.benefits) ? p.benefits : []),
      displayOrder: Number(p.displayOrder ?? 0),
    }))
    .sort((a: any, b: any) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
}

export const PremiumUpgradeModal: React.FC<PremiumUpgradeModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  featureTrigger = "general",
  onSuccess,
  onOpenLogin,
}) => {
  // Dynamic live plans from Admin Panel (subscription_plans table) / Supabase Cloud
  const [plans, setPlans] = useState<AdminPremiumPlan[]>(() => {
    const v2Local = normalizePaidPlans(getLocalSubscriptionPlans());
    if (v2Local.length > 0) return v2Local;
    const legacyLocal = normalizePaidPlans(getLocalPremiumPlans());
    return legacyLocal.length > 0 ? legacyLocal : DEFAULT_PREMIUM_PLANS;
  });

  // Re-fetch live Admin Panel plans from Supabase whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    fetchSubscriptionPlans()
      .then((livePlans) => {
        const filtered = normalizePaidPlans(livePlans);
        if (filtered.length > 0) setPlans(filtered);
      })
      .catch(() => {});
    fetchPremiumConfigFromCloud().catch(() => {});
  }, [isOpen]);

  // Listen to Realtime updates dispatched when Admin modifies plans
  useEffect(() => {
    const handler = (e: any) => {
      const incoming = e.detail?.plans || (Array.isArray(e.detail) ? e.detail : null);
      if (Array.isArray(incoming)) {
        const filtered = normalizePaidPlans(incoming);
        if (filtered.length > 0) setPlans(filtered);
      }
    };
    window.addEventListener("disha_plans_updated", handler);
    return () => {
      window.removeEventListener("disha_plans_updated", handler);
    };
  }, []);

  // Present all active configured plans dynamically
  const displayPlans = useMemo(() => {
    const active = normalizePaidPlans(plans);
    if (active.length > 0) return active;
    return DEFAULT_PREMIUM_PLANS.filter((p) => p.enabled !== false && Number(p.amount) > 0);
  }, [plans]);

  // Default selection: Yearly (recommended / best value) or first available
  const defaultSelectedId = useMemo(() => {
    const popular = displayPlans.find((p) => p.id === "yearly" || p.isPopular);
    return popular ? popular.id : displayPlans[0]?.id || "yearly";
  }, [displayPlans]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>(defaultSelectedId);
  const [gateway, setGateway] = useState<PaymentGatewayConfig | null>(null);
  const [status, setStatus] = useState<FlowStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [cashfreeOrderId, setCashfreeOrderId] = useState("");
  const [cashfreeSubscriptionId, setCashfreeSubscriptionId] = useState("");
  const [cashfreeIsAutoPay, setCashfreeIsAutoPay] = useState(false);
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState("");
  const [isRestoring, setIsRestoring] = useState(false);
  // Smooth handoff curtain between the plans sheet and the Cashfree gateway.
  const [isOpeningGateway, setIsOpeningGateway] = useState(false);

  // Secondary UPI QR modal state
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [utr, setUtr] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [upiOrderId, setUpiOrderId] = useState("");

  // Legal overlay view
  const [legalModal, setLegalModal] = useState<"none" | "terms" | "privacy">("none");

  // Coupon and promo state
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponError, setCouponError] = useState("");
  const [isCheckingCoupon, setIsCheckingCoupon] = useState(false);
  const [showCouponField, setShowCouponField] = useState(false);

  const selectedPlan =
    displayPlans.find((p) => p.id === selectedPlanId) || displayPlans[0] || null;

  const effectiveAmount =
    appliedCoupon?.final_amount != null
      ? appliedCoupon.final_amount
      : Number(selectedPlan?.amount || 0);

  const premium = usePremium(currentUser);
  const isAlreadyActiveAndLocked = premium.isPremium && !premium.isInRenewalWindow;

  const isBusy =
    status === "creating_order" ||
    status === "verifying" ||
    status === "submitted" ||
    isRestoring;

  // Re-validate coupon if user changes plan
  useEffect(() => {
    if (appliedCoupon && selectedPlan) {
      validateCouponCode(
        appliedCoupon.code || couponInput,
        selectedPlan.id,
        Number(selectedPlan.amount),
        currentUser?.id
      ).then((res) => {
        if (res.valid) {
          setAppliedCoupon(res);
        } else {
          setAppliedCoupon(null);
          setCouponError(res.error || "यह कूपन इस प्लान पर लागू नहीं है।");
        }
      });
    }
  }, [selectedPlanId]);

  // Track checkout funnel step (abandoned checkout tracking)
  useEffect(() => {
    if (isOpen && currentUser?.id && selectedPlan) {
      Promise.resolve(
        supabase
          .from("abandoned_checkouts")
          .insert({
            user_id: currentUser.id,
            user_email: currentUser.email || null,
            user_name: currentUser.name || null,
            plan_id: selectedPlan.id,
            amount: Number(selectedPlan.amount),
            checkout_step: "opened_modal",
            device_platform: Capacitor.isNativePlatform() ? "android" : "web",
          })
      ).catch(() => {});
    }
  }, [isOpen, currentUser?.id]);

  const handleApplyCoupon = async () => {
    if (!couponInput.trim() || !selectedPlan) return;
    setIsCheckingCoupon(true);
    setCouponError("");
    try {
      const res = await validateCouponCode(
        couponInput.trim(),
        selectedPlan.id,
        Number(selectedPlan.amount),
        currentUser?.id
      );
      if (res.valid) {
        setAppliedCoupon(res);
        setCouponError("");
        triggerHaptic("success");
      } else {
        setCouponError(res.error || "अमान्य कूपन कोड");
        triggerHaptic("warning");
      }
    } catch (err: any) {
      setCouponError(err?.message || "कूपन कोड की पुष्टि नहीं हो सकी");
    } finally {
      setIsCheckingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
    triggerHaptic("light");
  };

  // Keyboard close listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isBusy) {
        if (showUpiModal) setShowUpiModal(false);
        else if (legalModal !== "none") setLegalModal("none");
        else onClose();
      }
    };
    if (isOpen) window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, isBusy, showUpiModal, legalModal]);

  // Subscription updated listener
  useEffect(() => {
    if (!isOpen) return;
    const onSubscriptionUpdated = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail?.isPremium) {
        setStatus("success");
        setError("");
        setMessage("VIP पास सक्रिय हो गया!");
        triggerHaptic("success");
        setTimeout(() => {
          onSuccess?.();
          onClose();
        }, 1600);
      }
    };
    window.addEventListener("disha_subscription_updated", onSubscriptionUpdated);
    return () =>
      window.removeEventListener("disha_subscription_updated", onSubscriptionUpdated);
  }, [isOpen, onSuccess, onClose]);

  // Reset state on open and hide bottom banner ads so checkout is 100% clean
  useEffect(() => {
    if (!isOpen) {
      if (!premium.isPremium) {
        import("../../utils/admobService")
          .then(({ showBannerAd }) => showBannerAd(false).catch(() => {}))
          .catch(() => {});
      }
      return;
    }
    // Paywall is open: hide intrusive banner ad immediately
    import("../../utils/admobService")
      .then(({ hideBannerAd }) => hideBannerAd().catch(() => {}))
      .catch(() => {});

    setStatus("idle");
    setMessage("");
    setError("");
    setIsOpeningGateway(false);
    setCashfreeOrderId("");
    setCashfreeSubscriptionId("");
    setCashfreeIsAutoPay(false);
    setSelectedPlanId(defaultSelectedId);
    setShowUpiModal(false);
    setLegalModal("none");
    setUtr("");
    setUpiOrderId("");
    // Pre-warm Cashfree JS SDK and payment order session in the background
    // immediately so checkout opens with 0ms delay when the student taps unlock!
    prewarmCashfreeSdk();
    if (defaultSelectedId && currentUser?.id) {
      prewarmPaymentSession(defaultSelectedId, {
        id: currentUser.id,
        email: currentUser.email,
        name: currentUser.name,
        phone: (currentUser as any).phone,
      });
    }
    fetchPaymentGatewayConfigFromCloud().then(setGateway).catch(() => {});
  }, [isOpen, defaultSelectedId, premium.isPremium, currentUser]);

  // Pre-warm newly selected plan when user switches tabs (1 Week / 1 Month / 12 Months)
  useEffect(() => {
    if (isOpen && selectedPlanId && currentUser?.id) {
      prewarmPaymentSession(selectedPlanId, {
        id: currentUser.id,
        email: currentUser.email,
        name: currentUser.name,
        phone: (currentUser as any).phone,
      });
    }
  }, [isOpen, selectedPlanId, currentUser]);

  if (!isOpen) return null;

  const handleDismiss = () => {
    if (isBusy) return;
    triggerHaptic("light");
    playClickSound();
    onClose();
  };

  // Primary Action: Cashfree In-App Payment
  const handlePrimaryAction = async () => {
    if (isBusy) return;

    if (!selectedPlan) return;
    if (!currentUser?.id) {
      onOpenLogin?.();
      return;
    }

    triggerHaptic("medium");
    playClickSound();
    setError("");
    setStatus("creating_order");
    setMessage("सुरक्षित पेमेंट शुरू किया जा रहा है...");

    // Check if order session was pre-warmed in background
    const isPrewarmed = !!getCachedPrewarmedSession(selectedPlan.id);
    if (!isPrewarmed) {
      setIsOpeningGateway(true);
    }

    // Guaranteed timeout to ensure loading curtain never traps the user screen
    const curtainTimer = window.setTimeout(() => setIsOpeningGateway(false), 2000);

    try {
      const res = await initiateCashfreePayment(
        selectedPlan.id,
        {
          id: currentUser.id,
          email: currentUser.email,
          name: currentUser.name,
          phone: (currentUser as any).phone,
        },
        (s, msg) => {
          if (s === "creating_order") setStatus("creating_order");
          if (s === "ready_to_pay") {
            setStatus("ready_to_pay");
            setMessage(msg || "सुरक्षित वेबसाइट पेमेंट पेज खुल रहा है...");
          }
          if (s === "verifying") {
            setStatus("verifying");
            setMessage(msg || "भुगतान की पुष्टि की जा रही है...");
          }
          if (s === "failed") {
            setStatus("failed");
            setError(msg || "पेमेंट शुरू नहीं हो सका।");
          }
        },
        appliedCoupon?.code
      );

      if (res.orderId) setCashfreeOrderId(res.orderId);
      if (res.checkoutUrl) setLastCheckoutUrl(res.checkoutUrl);
      setCashfreeSubscriptionId(res.subscriptionId || "");
      setCashfreeIsAutoPay(Boolean(res.isAutoPay));

      if (!res.success) {
        if (res.error) {
          let displayError = res.error;
          if (typeof displayError === "string" && (displayError.includes("installer_package_not_approved") || displayError.includes("packageinstaller"))) {
            displayError = "सुरक्षित पेमेंट विंडो खोली जा रही है, कृपया प्रतीक्षा करें...";
          } else if (typeof displayError === "string" && displayError.trim().startsWith("{")) {
            try {
              const parsed = JSON.parse(displayError);
              displayError = parsed.message || parsed.error || "पेमेंट पूरा नहीं हुआ। आप दोबारा प्रयास कर सकते हैं।";
            } catch {}
          }
          setStatus("failed");
          setError(displayError);
          triggerHaptic("warning");
        } else {
          setStatus("idle");
        }
        return;
      }

      // Checkout window is now active (opened in Chrome Custom Tab or browser)
      setStatus("ready_to_pay");
      setMessage("पेमेंट विंडो खुली है। भुगतान पूरा करने के बाद यहाँ वापस आएं।");
    } catch (err: any) {
      console.error("[Cashfree] handlePrimaryAction error:", err);
      setStatus("failed");
      setError(err?.message || "पेमेंट विंडो खोलने में समस्या आई। कृपया दोबारा प्रयास करें।");
    } finally {
      window.clearTimeout(curtainTimer);
      setIsOpeningGateway(false);
    }
  };

  const handleActivationSuccess = () => {
    setStatus("success");
    setMessage("VIP पास सक्रिय हो गया! 🎉");
    triggerHaptic("success");
    triggerSuccessCelebration();
    premium.refresh().catch(() => {});
    syncEntitlementSnapshotFromServer().catch(() => {});
    setTimeout(() => {
      onSuccess?.();
      onClose();
    }, 1500);
  };

  // Verification (runs automatically, with Realtime and fallback)
  const handleVerifyPayment = async () => {
    if (!cashfreeOrderId && !cashfreeSubscriptionId) return;
    triggerHaptic("medium");
    setStatus("verifying");
    setError("");
    setMessage("भुगतान की पुष्टि की जा रही है...");

    const res =
      cashfreeIsAutoPay && cashfreeSubscriptionId
        ? await verifyCashfreeSubscription(cashfreeSubscriptionId)
        : await verifyCashfreeOrder(cashfreeOrderId);

    if (res.success || res.isPremium) {
      handleActivationSuccess();
    } else if (res.error && /FAILED|CANCELLED|USER_DROPPED|EXPIRED/i.test(res.error)) {
      setStatus("failed");
      setError(res.error);
      setMessage("");
    } else {
      setStatus("verifying");
      setMessage("भुगतान की पुष्टि लंबित है — बैकग्राउंड में जांच जारी है...");
    }
  };

  // Realtime subscription listener for instant activation without manual refresh
  useEffect(() => {
    if (!cashfreeOrderId || !currentUser?.id || status !== "verifying") return;

    let isMounted = true;
    let fallbackTimer: any = null;

    console.log("[Cashfree] Listening to Realtime for order:", cashfreeOrderId);

    const channel = supabase
      .channel(`payment_rt_${cashfreeOrderId}_${Date.now()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_subscriptions",
          filter: `user_id=eq.${currentUser.id}`,
        },
        (payload: any) => {
          if (!isMounted) return;
          console.log("[Cashfree Realtime] Subscription updated:", payload);
          if (payload.new && payload.new.status === "active") {
            handleActivationSuccess();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "orders",
          filter: `order_id=eq.${cashfreeOrderId}`,
        },
        (payload: any) => {
          if (!isMounted) return;
          console.log("[Cashfree Realtime] Order updated:", payload);
          if (payload.new && payload.new.status === "PAID") {
            handleActivationSuccess();
          }
        }
      )
      .subscribe();

    // 10-12s fallback verification query to Edge Function
    fallbackTimer = setTimeout(async () => {
      if (!isMounted) return;
      console.log("[Cashfree] 10s fallback verification triggered for:", cashfreeOrderId);
      const res = cashfreeIsAutoPay && cashfreeSubscriptionId
        ? await verifyCashfreeSubscription(cashfreeSubscriptionId)
        : await verifyCashfreeOrder(cashfreeOrderId);
      if (res.success || res.isPremium) {
        handleActivationSuccess();
      }
    }, 11000);

    return () => {
      isMounted = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      supabase.removeChannel(channel);
    };
  }, [cashfreeOrderId, currentUser?.id, status]);

  // Auto-verify when app resumes from background (e.g. returning from PhonePe/GPay)
  useEffect(() => {
    if (!isOpen || !Capacitor.isNativePlatform()) return;

    let sub: any = null;
    let isSubscribed = true;

    try {
      CapacitorApp.addListener("appStateChange", (state) => {
        if (!isSubscribed) return;
        if (state.isActive && (cashfreeOrderId || cashfreeSubscriptionId)) {
          console.log("[Cashfree] App resumed, auto-verifying payment...");
          handleVerifyPayment();
        }
      }).then((handle) => {
        if (isSubscribed) {
          sub = handle;
        } else {
          handle.remove();
        }
      });
    } catch (e) {
      console.warn("[Cashfree] Failed to register appStateChange listener:", e);
    }

    return () => {
      isSubscribed = false;
      if (sub && typeof sub.remove === "function") {
        sub.remove();
      }
    };
  }, [isOpen, cashfreeOrderId, cashfreeSubscriptionId]);

  // Restore Purchases
  const handleRestore = async () => {
    if (!currentUser?.id) {
      onOpenLogin?.();
      return;
    }
    triggerHaptic("light");
    setIsRestoring(true);
    setError("");
    setMessage("सक्रिय VIP पास की जांच की जा रही है...");

    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_premium, vip_expiry, premium_plan_id")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (profile?.is_premium) {
        const isExpired =
          profile.vip_expiry &&
          new Date(profile.vip_expiry).getTime() < Date.now();
        if (!isExpired) {
          triggerSuccessCelebration();
          window.dispatchEvent(
            new CustomEvent("disha_subscription_updated", {
              detail: { isPremium: true, planId: profile.premium_plan_id },
            })
          );
          setStatus("success");
          setMessage("आपका VIP पास सफलतापूर्वक रिस्टोर हो गया! 🎉");
          triggerHaptic("success");
          setTimeout(() => {
            onSuccess?.();
            onClose();
          }, 1600);
          return;
        }
      }

      const { data: recentOrder } = await supabase
        .from("orders")
        .select("order_id, status, plan_id")
        .eq("user_id", currentUser.id)
        .eq("status", "PAID")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (recentOrder) {
        triggerSuccessCelebration();
        window.dispatchEvent(
          new CustomEvent("disha_subscription_updated", {
            detail: {
              isPremium: true,
              orderId: recentOrder.order_id,
              planId: recentOrder.plan_id,
            },
          })
        );
        setStatus("success");
        setMessage("आपका VIP पास सफलतापूर्वक रिस्टोर हो गया! 🎉");
        triggerHaptic("success");
        setTimeout(() => {
          onSuccess?.();
          onClose();
        }, 1600);
        return;
      }

      setError("कोई सक्रिय VIP पास नहीं मिला।");
      triggerHaptic("warning");
    } catch {
      setError("रिस्टोर करने में समस्या आई।");
    } finally {
      setIsRestoring(false);
    }
  };

  // UPI Manual Flow Handlers
  const upiLink =
    selectedPlan && gateway?.upi?.upiId
      ? generateUpiDeepLink(
          gateway.upi.upiId,
          gateway.upi.payeeName,
          Number(selectedPlan.amount),
          selectedPlan.name
        )
      : "";

  const copyUpiId = async () => {
    if (!gateway?.upi?.upiId) return;
    try {
      await navigator.clipboard.writeText(gateway.upi.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {}
  };

  const handleSubmitUtr = async () => {
    if (!selectedPlan || !currentUser?.id) return;
    if (utr.trim().length < 6) {
      setError("कृपया मान्य UTR दर्ज करें (कम से कम 6 अक्षर)।");
      return;
    }
    triggerHaptic("medium");
    setStatus("submitted");
    setError("");
    const res = await submitStudentUpiPayment({
      userId: currentUser.id,
      userEmail: currentUser.email,
      userName: currentUser.name,
      planId: selectedPlan.id,
      amount: Number(selectedPlan.amount),
      utrNumber: utr.trim(),
    });
    if (res.success) {
      setUpiOrderId(res.orderId || "");
      setMessage("UTR सबमिट हो गया! एडमिन जांच के बाद VIP सक्रिय होगा।");
      triggerHaptic("success");
    } else {
      setStatus("failed");
      setError(res.error || "UTR सबमिट नहीं हो सका।");
      triggerHaptic("warning");
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 dark:bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="relative w-full h-full max-w-lg bg-white dark:bg-[#0D091F] text-slate-900 dark:text-white flex flex-col select-none overflow-hidden shadow-2xl transition-colors sm:rounded-3xl sm:h-[94vh] sm:max-h-[820px] sm:border sm:border-purple-200/80 sm:dark:border-[#7045D8]/30"
        >
          {/* Ambient Background Glow */}
          <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-96 h-72 bg-gradient-to-b from-[#7045D8]/20 to-transparent dark:from-[#7045D8]/30 rounded-full blur-[90px] pointer-events-none" />
          <div className="absolute top-1/3 -right-24 w-60 h-60 bg-amber-400/15 dark:bg-amber-500/10 rounded-full blur-[80px] pointer-events-none" />

          {/* ───────────────────────────────────────────────────────────── */}
          {/* 1. TOP APP BAR (PhysicsWallah / Testbook Style)                */}
          {/* ───────────────────────────────────────────────────────────── */}
          <header className="relative flex items-center justify-between px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 dark:border-white/5 z-20 shrink-0 bg-white/80 dark:bg-[#0D091F]/80 backdrop-blur-md">
            <button
              onClick={handleDismiss}
              disabled={isBusy}
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-600 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white/80 flex items-center justify-center transition-all cursor-pointer disabled:opacity-40"
              aria-label="Close"
            >
              <X size={18} />
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#7045D8]/10 via-amber-500/15 to-[#7045D8]/10 border border-[#7045D8]/20 dark:border-amber-400/30">
              <Crown className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-[11px] font-black tracking-wider bg-gradient-to-r from-[#7045D8] to-amber-600 dark:from-purple-300 dark:to-amber-300 bg-clip-text text-transparent uppercase font-mono">
                Disha VIP Pass
              </span>
            </div>

            <button
              type="button"
              onClick={handleRestore}
              disabled={isBusy}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-purple-300/70 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-40 px-2 py-1"
            >
              Restore
            </button>
          </header>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* 2. SCROLLABLE PAYWALL BODY                                     */}
          {/* ───────────────────────────────────────────────────────────── */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 custom-scrollbar z-10">
            {/* Hero Value Headline */}
            <div className="text-center space-y-1.5 pt-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 mb-1">
                <Sparkles size={11} />
                <span>RPSC • RSMSSB • CET 2026-27</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                राजस्थान परीक्षा सम्पूर्ण VIP पास
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-purple-200/80 font-medium max-w-sm mx-auto">
                20,000+ PYQ, प्रामाणिक व्याख्या, 24×7 AI ट्यूटर और लाइव टेस्ट बिना किसी विज्ञापन के
              </p>
            </div>

            {/* Feature Badges Grid (4 Pillars) */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { icon: ShieldCheck, title: "100% Ad-Free", desc: "बिना रुकावट एकाग्र पढ़ाई" },
                { icon: CheckCircle2, title: "20,000+ PYQ", desc: "सम्पूर्ण व्याख्या व शॉर्ट नोट्स" },
                { icon: Zap, title: "Disha AI ट्यूटर", desc: "24×7 तुरंत डाउट समाधान" },
                { icon: Crown, title: "लाइव 1v1 बैटल", desc: "राजस्थान स्टेट मेरिट रैंक" },
              ].map((feat, idx) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-[#16102D] border border-slate-200/70 dark:border-white/5"
                  >
                    <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-[#7045D8]/20 text-[#7045D8] dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                        {feat.title}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-purple-200/60 truncate">
                        {feat.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Subscription Plans Section */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-purple-300/70">
                  अपना प्लान चुनें
                </span>
                <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <ShieldCheck size={12} />
                  <span>तुरंत एक्टिवेशन</span>
                </span>
              </div>

              <div role="radiogroup" aria-label="Subscription Plans" className="space-y-3">
                {displayPlans.map((plan) => {
                  const isSelected = plan.id === selectedPlan?.id;
                  const isYearly = plan.id === "yearly";
                  const isTrial = plan.id === "trial_weekly" || plan.isAutoPay;
                  const isBestValue =
                    isYearly ||
                    plan.isPopular ||
                    /बेस्ट|बेस्ट वैल्यू|best\s*value/i.test(plan.tag || "");

                  const displayTitle = plan.hindiName || plan.name;

                  const subtitle = formatPlanSubtitle(plan);
                  const strikePrice =
                    plan.originalAmount && plan.originalAmount > plan.amount
                      ? `₹${plan.originalAmount}`
                      : isYearly
                      ? "₹499"
                      : null;

                  let badgeLabel = plan.tag || "";
                  if (!badgeLabel) {
                    if (isBestValue) badgeLabel = "⭐ सबसे लोकप्रिय (Best Value • Save 70%)";
                    else if (isTrial) badgeLabel = "⚡ ₹1 टेस्ट ड्राइव";
                    else if (plan.id === "monthly") badgeLabel = "रिवीजन पास";
                  }

                  return (
                    <button
                      key={plan.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        triggerHaptic("light");
                        playClickSound();
                        setSelectedPlanId(plan.id);
                        setStatus("idle");
                        setError("");
                      }}
                      disabled={isBusy}
                      className={`w-full text-left p-4 rounded-2xl border-2 transition-all cursor-pointer relative disabled:opacity-50 flex items-center justify-between gap-3 ${
                        isSelected
                          ? isBestValue
                            ? "bg-gradient-to-r from-amber-500/10 via-[#7045D8]/10 to-amber-500/10 dark:from-amber-500/20 dark:via-[#7045D8]/20 dark:to-amber-500/10 border-amber-500 dark:border-amber-400 shadow-[0_8px_25px_rgba(245,158,11,0.2)] ring-2 ring-amber-400/40"
                            : "bg-purple-50 dark:bg-[#7045D8]/20 border-[#7045D8] dark:border-[#A78BFA] shadow-[0_8px_20px_rgba(112,69,216,0.18)] ring-2 ring-[#7045D8]/30"
                          : "bg-white dark:bg-[#16102D] border-slate-200 dark:border-white/10 hover:border-purple-300 dark:hover:border-white/20"
                      }`}
                    >
                      {/* Top Pill on Card */}
                      {badgeLabel && (
                        <div className="absolute -top-2.5 left-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-xs ${
                              isBestValue
                                ? "bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 font-bold"
                                : "bg-[#7045D8] text-white"
                            }`}
                          >
                            {badgeLabel}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-3 min-w-0 pt-0.5">
                        {/* Radio Checkbox Indicator */}
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center transition-all shrink-0 ${
                            isSelected
                              ? isBestValue
                                ? "bg-amber-500 text-slate-950 shadow-xs"
                                : "bg-[#7045D8] text-white shadow-xs"
                              : "border-2 border-slate-300 dark:border-white/30 bg-transparent"
                          }`}
                        >
                          {isSelected && <Check size={12} strokeWidth={3.5} />}
                        </div>

                        {/* Title & Description */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                              {displayTitle}
                            </span>
                            {strikePrice && (
                              <span className="text-xs line-through text-slate-400 dark:text-purple-300/50">
                                {strikePrice}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-purple-200/70 font-medium mt-0.5">
                            {subtitle}
                          </p>
                        </div>
                      </div>

                      {/* Price on Right */}
                      <div className="flex flex-col items-end shrink-0 pl-2">
                        <div className="text-xl sm:text-2xl font-black text-[#7045D8] dark:text-amber-400 font-mono tracking-tight">
                          ₹{plan.amount}
                        </div>
                        {isYearly && (
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            केवल ₹12/माह
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active VIP Status & My Subscription Summary */}
            {premium.isPremium && (
              <div
                className={`p-3.5 rounded-2xl text-xs font-medium space-y-2 ${
                  isAlreadyActiveAndLocked
                    ? "bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                    : "bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      isAlreadyActiveAndLocked
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  />
                  <div className="leading-snug flex-1 min-w-0">
                    <span className="font-bold block">
                      {isAlreadyActiveAndLocked
                        ? `आपका ${premium.planName || "VIP"} प्लान सक्रिय है!`
                        : `नवीनीकरण उपलब्ध (${premium.planName || "VIP"})`}
                    </span>
                    <p className="text-[11px] opacity-90 mt-0.5">
                      स्थिति: {premium.state || "ACTIVE"} • मान्य:{" "}
                      {premium.expiresAt
                        ? new Date(premium.expiresAt).toLocaleDateString("hi-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : "Active"}{" "}
                      ({premium.daysLeft} दिन शेष)
                    </p>
                  </div>
                </div>
                {Array.isArray(premium.orders) && premium.orders.length > 0 && (
                  <div className="pt-2 border-t border-current/15 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                      हाल के ऑर्डर व भुगतान (Payment History)
                    </p>
                    {premium.orders.slice(0, 3).map((ord) => (
                      <div key={ord.order_id} className="flex items-center justify-between text-[11px] opacity-90">
                        <span className="font-mono truncate max-w-[150px]">{ord.order_id}</span>
                        <span>₹{ord.amount} • {ord.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Status / Error Alert */}
            {(error || (message && status !== "idle" && status !== "verifying" && status !== "ready_to_pay")) && (
              <div
                className={`p-3 rounded-2xl text-xs font-medium flex items-center gap-2 ${
                  error
                    ? "bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300"
                    : "bg-purple-50 dark:bg-[#7045D8]/20 border border-purple-200 dark:border-[#7045D8]/30 text-purple-900 dark:text-purple-100"
                }`}
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-500 dark:text-amber-400" />
                ) : error ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
                )}
                <span className="leading-snug">{error || message}</span>
              </div>
            )}

            {/* Trust Points */}
            <div className="flex items-center justify-around py-2 px-1 text-[11px] text-slate-500 dark:text-purple-200/60 font-medium border-t border-slate-100 dark:border-white/5">
              <span className="flex items-center gap-1">
                <ShieldCheck size={14} className="text-emerald-500" />
                <span>100% सुरक्षित</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Zap size={14} className="text-amber-500" />
                <span>इंस्टेंट 0ms एक्टिवेशन</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Lock size={13} className="text-[#7045D8] dark:text-purple-300" />
                <span>Cashfree Official</span>
              </span>
            </div>
          </div>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* 3. FIXED BOTTOM STICKY CTA BAR (Testbook / PW Style)          */}
          {/* ───────────────────────────────────────────────────────────── */}
          <footer className="relative px-4 sm:px-6 pt-3 pb-5 border-t border-slate-100 dark:border-white/5 bg-white/95 dark:bg-[#130E26]/95 backdrop-blur-md z-20 shrink-0 space-y-2.5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={
                  status === "verifying"
                    ? "verifying"
                    : status === "ready_to_pay"
                    ? "ready"
                    : "cta"
                }
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                {status === "verifying" ? (
                  <div className="flex flex-col gap-2 w-full">
                    <div className="p-3.5 rounded-2xl bg-purple-50/95 dark:bg-[#7045D8]/20 border border-purple-200 dark:border-[#7045D8]/40 backdrop-blur-sm text-center space-y-2 shadow-xs">
                      <div className="flex items-center justify-center gap-2 text-slate-900 dark:text-white font-black text-sm">
                        <Loader2 className="w-5 h-5 animate-spin text-[#7045D8] dark:text-amber-400" />
                        <span>भुगतान की पुष्टि की जा रही है...</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-purple-200/80">
                        कृपया प्रतीक्षा करें, आपका VIP पास स्वतः सक्रिय हो रहा है।
                      </p>
                      <button
                        type="button"
                        onClick={handleVerifyPayment}
                        className="text-[11px] text-[#7045D8] hover:text-[#5B32BF] dark:text-amber-400 dark:hover:text-amber-300 underline font-bold pt-1 cursor-pointer"
                      >
                        Payment done but not activated? Refresh
                      </button>
                    </div>
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setStatus("idle");
                          setIsOpeningGateway(false);
                          setCashfreeOrderId("");
                          setCashfreeSubscriptionId("");
                          setLastCheckoutUrl("");
                          setMessage("");
                          setError("");
                        }}
                        className="text-[11px] text-slate-400 hover:text-slate-600 dark:text-purple-300/60 transition-colors cursor-pointer"
                      >
                        रद्द करें या दोबारा प्रयास करें
                      </button>
                    </div>
                  </div>
                ) : status === "ready_to_pay" ? (
                  <div className="flex flex-col gap-2 w-full">
                    <div className="p-3.5 rounded-2xl bg-purple-50/95 dark:bg-[#7045D8]/20 border border-purple-200 dark:border-purple-400/40 backdrop-blur-md text-center space-y-2 shadow-md">
                      <div className="flex items-center justify-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                        <span>पेमेंट विंडो खुली हुई है</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-purple-200/80">
                        UPI/कार्ड से भुगतान पूरा करने के बाद यहाँ वापस आएं।
                      </p>
                      <button
                        type="button"
                        onClick={handleVerifyPayment}
                        className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-xs sm:text-sm tracking-wide transition-all shadow-[0_4px_15px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2 cursor-pointer mt-1"
                      >
                        <CheckCircle2 className="w-4 h-4 text-white" />
                        <span>मैंने भुगतान कर दिया है (सत्यापित करें)</span>
                      </button>
                      {lastCheckoutUrl && (
                        <button
                          type="button"
                          onClick={async () => {
                            setIsOpeningGateway(true);
                            await openCashfreeCheckoutUrl(lastCheckoutUrl);
                            window.setTimeout(() => setIsOpeningGateway(false), 80);
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-purple-100/70 hover:bg-purple-200/80 border border-purple-200 text-purple-900 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/10 dark:text-purple-200 font-bold text-[11px] flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>गेटवे दोबारा खोलें</span>
                        </button>
                      )}
                    </div>
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setStatus("idle");
                          setIsOpeningGateway(false);
                          setCashfreeOrderId("");
                          setCashfreeSubscriptionId("");
                          setLastCheckoutUrl("");
                          setMessage("");
                          setError("");
                        }}
                        className="text-[11px] text-slate-400 hover:text-slate-600 dark:text-purple-300/60 transition-colors cursor-pointer"
                      >
                        रद्द करें या दोबारा प्रयास करें
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 w-full">
                    {/* Promo Code / Coupon Section */}
                    {!isAlreadyActiveAndLocked && (
                      <div className="rounded-2xl border border-purple-200/60 dark:border-purple-800/40 bg-purple-50/50 dark:bg-purple-950/20 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-purple-200">
                            <Tag className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                            <span>कूपन कोड / Promo Code</span>
                          </div>
                          {!showCouponField && !appliedCoupon && (
                            <button
                              type="button"
                              onClick={() => setShowCouponField(true)}
                              className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer"
                            >
                              कूपन जोड़ें
                            </button>
                          )}
                        </div>

                        {appliedCoupon ? (
                          <div className="flex items-center justify-between bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-xl px-3 py-2">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono font-bold text-xs text-emerald-700 dark:text-emerald-300 tracking-wider">
                                    {appliedCoupon.code}
                                  </span>
                                  <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-bold px-1.5 py-0.5 rounded-full">
                                    ₹{appliedCoupon.discount_amount} की छूट लागू
                                  </span>
                                </div>
                                <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                  {appliedCoupon.discount_type === "PERCENTAGE"
                                    ? `${appliedCoupon.discount_value}% प्रतिशत छूट`
                                    : `₹${appliedCoupon.discount_value} फ्लैट छूट`}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleRemoveCoupon}
                              className="text-slate-400 hover:text-red-500 transition-colors p-1"
                              title="कूपन हटाएं"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : showCouponField ? (
                          <div className="space-y-1.5">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={couponInput}
                                onChange={(e) => {
                                  setCouponInput(e.target.value.toUpperCase());
                                  if (couponError) setCouponError("");
                                }}
                                placeholder="कूपन कोड दर्ज करें (उदा. DISHA20)"
                                className="flex-1 px-3 py-2 text-xs font-mono font-bold rounded-xl border border-purple-200 dark:border-purple-800 bg-white dark:bg-purple-950/60 text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500 uppercase"
                              />
                              <button
                                type="button"
                                onClick={handleApplyCoupon}
                                disabled={isCheckingCoupon || !couponInput.trim()}
                                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-bold text-xs disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                              >
                                {isCheckingCoupon ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  "लागू करें"
                                )}
                              </button>
                            </div>
                            {couponError && (
                              <p className="text-[11px] text-red-500 dark:text-red-400 font-medium">
                                {couponError}
                              </p>
                            )}
                          </div>
                        ) : null}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handlePrimaryAction}
                      disabled={isBusy || isAlreadyActiveAndLocked}
                      className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-[#7045D8] via-[#8553F2] to-amber-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-base sm:text-lg tracking-wide transition-all shadow-[0_6px_25px_rgba(112,69,216,0.4)] dark:shadow-[0_6px_30px_rgba(112,69,216,0.6)] border border-purple-300/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin text-white" />
                          <span>कृपया प्रतीक्षा करें...</span>
                        </>
                      ) : isAlreadyActiveAndLocked ? (
                        <span>प्रीमियम सक्रिय ({premium.daysLeft} दिन शेष)</span>
                      ) : (
                        <>
                          <span>₹{effectiveAmount} में VIP पास अनलॉक करें</span>
                          {appliedCoupon && appliedCoupon.discount_amount && appliedCoupon.discount_amount > 0 && (
                            <span className="text-xs line-through text-white/70 font-normal">
                              ₹{selectedPlan?.amount}
                            </span>
                          )}
                          <Sparkles className="w-5 h-5 text-amber-300 shrink-0" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {/* UPI Alternative & Legal Links */}
            <div className="flex items-center justify-between px-1 text-[11px] text-slate-400 dark:text-purple-300/50">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLegalModal("terms")}
                  className="hover:text-purple-700 dark:hover:text-purple-200 transition-colors cursor-pointer"
                >
                  Terms
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => setLegalModal("privacy")}
                  className="hover:text-purple-700 dark:hover:text-purple-200 transition-colors cursor-pointer"
                >
                  Privacy
                </button>
              </div>

              {gateway?.upi?.enabled && (
                <button
                  type="button"
                  onClick={() => setShowUpiModal(true)}
                  className="text-purple-600 hover:text-purple-800 dark:text-amber-400 dark:hover:text-amber-300 font-bold transition-colors cursor-pointer"
                >
                  Pay via UPI QR ➔
                </button>
              )}
            </div>
          </footer>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* 4. SECONDARY MODALS (UPI QR & LEGAL)                           */}
          {/* ───────────────────────────────────────────────────────────── */}
          {/* Secondary UPI QR Overlay Sheet */}
          {showUpiModal && (
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="absolute inset-0 bg-white/98 dark:bg-[#0D091F]/98 border border-purple-200 dark:border-[#7045D8]/40 backdrop-blur-xl z-30 p-6 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <QrCode size={18} className="text-amber-500" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white tracking-wide">
                    UPI QR Payment
                  </span>
                </div>
                <button
                  onClick={() => setShowUpiModal(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              {upiLink && (
                <div className="flex flex-col items-center my-auto">
                  <img
                    src={generateUpiQrUrl(upiLink, 180)}
                    alt="UPI QR Code"
                    className="w-44 h-44 rounded-2xl bg-white p-2 shadow-lg mb-3 border border-purple-100 dark:border-transparent"
                    loading="lazy"
                  />
                  <div className="flex items-center gap-2 bg-purple-50 dark:bg-[#7045D8]/20 border border-purple-200 dark:border-[#7045D8]/40 px-3 py-1.5 rounded-xl mb-1">
                    <span className="text-xs font-mono text-slate-800 dark:text-white/90">
                      {gateway?.upi?.upiId}
                    </span>
                    <button
                      type="button"
                      onClick={copyUpiId}
                      className="p-1 text-purple-600 hover:text-purple-900 dark:text-purple-300 dark:hover:text-white cursor-pointer transition-colors"
                      title="Copy UPI ID"
                    >
                      {copiedUpi ? (
                        <CheckCircle2 size={13} className="text-emerald-500" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-purple-200/60">
                    ₹{selectedPlan?.amount} • {gateway?.upi?.payeeName}
                  </span>
                </div>
              )}

              <div className="space-y-2.5 mt-auto">
                <input
                  type="text"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                  placeholder="12-digit UTR / Transaction ID"
                  className="w-full px-4 py-3 rounded-xl text-xs font-mono font-bold border border-purple-200 dark:border-[#7045D8]/40 bg-slate-50 dark:bg-[#16102D] text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:border-amber-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleSubmitUtr}
                  disabled={isBusy || utr.trim().length < 6}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#7045D8] to-amber-500 hover:brightness-110 text-white font-extrabold text-xs tracking-wide transition-all cursor-pointer disabled:opacity-50"
                >
                  Submit UTR
                </button>
                {upiOrderId && (
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400 text-center font-medium">
                    Order ID: {upiOrderId.slice(-8)} submitted for verification.
                  </p>
                )}
              </div>
            </motion.div>
          )}

          {/* Legal Information Modal Sheet */}
          {legalModal !== "none" && (
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="absolute inset-0 bg-white/98 dark:bg-[#0D091F]/98 border border-purple-200 dark:border-[#7045D8]/40 backdrop-blur-xl z-30 p-6 flex flex-col"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400 tracking-wide uppercase">
                  {legalModal === "terms" ? "Terms of Use" : "Privacy Policy"}
                </span>
                <button
                  onClick={() => setLegalModal("none")}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="overflow-y-auto text-xs text-slate-700 dark:text-purple-100/80 space-y-3 pr-1 my-auto leading-relaxed max-h-[400px]">
                {legalModal === "terms" ? (
                  <>
                    <p>
                      <strong>1. सदस्यता और नवीनीकरण:</strong> VIP पास की वैधता चुने
                      गए प्लान (मासिक, वार्षिक, आजीवन) के अनुसार निर्धारित होती है।
                    </p>
                    <p>
                      <strong>2. रिफंड नीति:</strong> डिजिटल सामग्री तुरंत अनलॉक होने
                      के कारण भुगतान के बाद रिफंड केवल तकनीकी त्रुटि की स्थिति में
                      लागू होता है।
                    </p>
                    <p>
                      <strong>3. उपयोग की शर्तें:</strong> परीक्षा अध्ययन सामग्री केवल
                      व्यक्तिगत उपयोग के लिए है। व्यावसायिक पुनर्वितरण वर्जित है।
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>1. डेटा गोपनीयता:</strong> हम आपकी व्यक्तिगत जानकारी और
                      परीक्षा प्रगति डेटा को सुरक्षित रखते हैं।
                    </p>
                    <p>
                      <strong>2. भुगतान सुरक्षा:</strong> भुगतान की सभी प्रक्रियाएं
                      Cashfree व NPCI अनुमोदित गेटवे द्वारा 256-bit एन्क्रिप्शन से
                      सुरक्षित हैं।
                    </p>
                    <p>
                      <strong>3. तृतीय-पक्ष साझाकरण:</strong> आपका डेटा किसी भी तृतीय
                      पक्ष के साथ व्यावसायिक उपयोग के लिए साझा नहीं किया जाता।
                    </p>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLegalModal("none")}
                className="w-full py-3 mt-4 rounded-xl bg-purple-100 hover:bg-purple-200 border border-purple-200 text-purple-900 dark:bg-[#7045D8]/20 dark:hover:bg-[#7045D8]/30 dark:border-[#7045D8]/40 dark:text-white font-bold text-xs cursor-pointer transition-colors"
              >
                Close
              </button>
            </motion.div>
          )}
        </motion.div>

        {/* Smooth handoff curtain: the plans sheet fades into the Cashfree
            gateway and smoothly returns when the payment window closes. */}
        <AnimatePresence>
          {isOpeningGateway && (
            <motion.div
              key="gateway-curtain"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-gradient-to-b from-purple-100/95 via-white/98 to-purple-50/95 dark:from-[#241653] dark:via-[#150F2B] dark:to-black pointer-events-none"
            >
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1, rotate: 360 }}
                exit={{ scale: 0.9, opacity: 0 }}
                transition={{
                  rotate: { duration: 1.2, ease: "linear", repeat: Infinity },
                  scale: { duration: 0.35, ease: "easeOut" },
                  opacity: { duration: 0.35, ease: "easeOut" },
                }}
                className="w-14 h-14 rounded-full border-[3px] border-purple-300 dark:border-purple-400/25 border-t-[#7045D8] dark:border-t-amber-400 shadow-[0_0_30px_rgba(112,69,216,0.3)] dark:shadow-[0_0_30px_rgba(112,69,216,0.5)]"
              />
              <div className="text-center space-y-1.5 px-8">
                <p className="text-slate-900 dark:text-white font-black text-sm tracking-wide">
                  सुरक्षित पेमेंट गेटवे खुल रहा है...
                </p>
                <p className="text-purple-700 dark:text-purple-200/70 text-[11px]">
                  कृपया प्रतीक्षा करें
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AnimatePresence>
  );
};

export default PremiumUpgradeModal;
