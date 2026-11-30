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
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { UserProfile } from "../../types";
import { supabase } from "../../lib/supabase";
import { triggerHaptic, playClickSound } from "../../utils/audioFeedback";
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

export const PremiumUpgradeModal: React.FC<PremiumUpgradeModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  featureTrigger = "general",
  onSuccess,
  onOpenLogin,
}) => {
  // Dynamic live plans from admin panel / Supabase Cloud
  const [plans, setPlans] = useState<AdminPremiumPlan[]>(() => {
    const local = getLocalPremiumPlans().filter((p) => p.enabled !== false && Number(p.amount) > 0);
    return local.length > 0 ? local : DEFAULT_PREMIUM_PLANS;
  });

  // Re-fetch cloud plans whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    fetchPremiumConfigFromCloud().then((res) => {
      if (res?.plans && res.plans.length > 0) {
        const filtered = res.plans.filter((p) => p.enabled !== false && Number(p.amount) > 0);
        if (filtered.length > 0) setPlans(filtered);
      }
    }).catch(() => {});
  }, [isOpen]);

  // Listen to Realtime updates dispatched when Admin saves changes
  useEffect(() => {
    const handler = (e: any) => {
      if (e.detail?.plans && Array.isArray(e.detail.plans)) {
        const filtered = e.detail.plans.filter((p: any) => p.enabled !== false && Number(p.amount) > 0);
        if (filtered.length > 0) setPlans(filtered);
      }
    };
    window.addEventListener("disha_premium_config_updated", handler);
    return () => window.removeEventListener("disha_premium_config_updated", handler);
  }, []);

  // Ensure we present exactly 3 clean plans matching the reference structure
  const displayPlans = useMemo(() => {
    if (plans.length >= 3) return plans.slice(0, 3);
    const defaults = DEFAULT_PREMIUM_PLANS.filter((p) =>
      ["monthly", "yearly", "lifetime"].includes(p.id)
    );
    const combined = [...plans];
    for (const d of defaults) {
      if (combined.length < 3 && !combined.some((p) => p.id === d.id)) {
        combined.push(d);
      }
    }
    return combined;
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

  const selectedPlan =
    displayPlans.find((p) => p.id === selectedPlanId) || displayPlans[0] || null;

  const premium = usePremium(currentUser);
  const isAlreadyActiveAndLocked = premium.isPremium && !premium.isInRenewalWindow;

  const isBusy =
    status === "creating_order" ||
    status === "verifying" ||
    status === "submitted" ||
    isRestoring;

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
        }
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
    } else {
      setStatus("verifying");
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
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-black/60 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="relative w-full max-w-[400px] min-h-[580px] bg-gradient-to-b from-white via-purple-50/40 to-slate-50 dark:from-[#261552] dark:via-[#1B1536] dark:to-[#130E26] text-slate-900 dark:text-white rounded-[36px] border border-purple-200/90 dark:border-[#7045D8]/30 shadow-[0_20px_60px_-15px_rgba(112,69,216,0.18),0_0_40px_rgba(112,69,216,0.08)] dark:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85),0_0_50px_rgba(112,69,216,0.25)] overflow-hidden flex flex-col p-6 sm:p-7 select-none transition-colors"
        >
          {/* Subtle cosmic ambient background glow with Disha Purple & Gold */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 bg-purple-300/30 dark:bg-[#7045D8]/30 rounded-full blur-[80px] pointer-events-none" />
          <div className="absolute top-1/3 -right-20 w-48 h-48 bg-amber-400/20 dark:bg-amber-500/15 rounded-full blur-[70px] pointer-events-none" />

          {/* Top Bar: Centered Brand VIP Badge with close button */}
          <div className="relative flex items-center justify-between w-full mb-3.5 z-10">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#7045D8]/15 via-amber-500/15 to-[#7045D8]/10 border border-[#7045D8]/30 dark:border-amber-400/30 shadow-xs">
              <Crown className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
              <span className="text-[11px] font-black tracking-wider bg-gradient-to-r from-[#7045D8] to-amber-600 dark:from-purple-300 dark:to-amber-300 bg-clip-text text-transparent uppercase">
                Disha VIP Pass
              </span>
            </div>
            <button
              onClick={handleDismiss}
              disabled={isBusy}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 active:scale-90 text-slate-500 hover:text-slate-800 dark:bg-white/10 dark:hover:bg-white/20 dark:border-white/10 dark:text-white/80 dark:hover:text-white flex items-center justify-center transition-all cursor-pointer disabled:opacity-40"
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>

          {/* Hero Headline & Subtitle */}
          <div className="text-center px-1 mb-4 z-10">
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-snug">
              RPSC व RSMSSB सम्पूर्ण VIP एक्सेस
            </h2>
            <p className="text-xs text-slate-500 dark:text-purple-200/80 font-medium mt-0.5">
              परीक्षा की सटीक तैयारी, बिना किसी रुकावट व विज्ञापन के
            </p>
          </div>

          {/* 3 Subscription Plan Options */}
          <div
            role="radiogroup"
            aria-label="Subscription Plans"
            className="space-y-2.5 mb-4 z-10"
          >
            {displayPlans.map((plan) => {
              const isSelected = plan.id === selectedPlan?.id;
              const isYearly = plan.id === "yearly";
              const isTrial = plan.id === "trial_weekly" || plan.isAutoPay;
              const isBestValue =
                isYearly ||
                plan.isPopular ||
                /बेस्ट|बेस्ट वैल्यू|best\s*value/i.test(plan.tag || "");

              let displayTitle = plan.hindiName || plan.name;
              if (isTrial) displayTitle = "7 दिन स्पेशल ट्रायल";
              else if (plan.id === "monthly") displayTitle = "1 माह पास";
              else if (isYearly) displayTitle = "12 माह वार्षिक पास";

              const subtitle = formatPlanSubtitle(plan);
              const strikePrice =
                plan.originalAmount && plan.originalAmount > plan.amount
                  ? `₹${plan.originalAmount}`
                  : isYearly
                  ? "₹499"
                  : null;

              let badgeLabel = "";
              if (isBestValue) badgeLabel = "⭐ सर्वोत्तम मूल्य (Best Value)";
              else if (isTrial) badgeLabel = "⚡ ₹1 टेस्ट ड्राइव";
              else if (plan.id === "monthly") badgeLabel = "रिवीजन पास";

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
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer relative disabled:opacity-50 flex items-center justify-between gap-3 ${
                    isSelected
                      ? isBestValue
                        ? "bg-gradient-to-r from-amber-500/10 via-[#7045D8]/10 to-amber-500/10 dark:from-amber-500/15 dark:to-[#7045D8]/20 border-amber-400 dark:border-amber-400 shadow-[0_4px_20px_rgba(245,158,11,0.15)] ring-2 ring-amber-400/40"
                        : "bg-purple-50 dark:bg-[#7045D8]/20 border-[#7045D8] dark:border-[#A78BFA] shadow-[0_4px_15px_rgba(112,69,216,0.15)] ring-2 ring-[#7045D8]/30"
                      : "bg-white/80 dark:bg-[#1B1536]/80 border-slate-200/90 dark:border-[#31275E] hover:border-purple-300 dark:hover:border-[#7045D8]/50"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Custom Radio Check Circle */}
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center transition-all shrink-0 ${
                        isSelected
                          ? isBestValue
                            ? "bg-gradient-to-tr from-amber-500 to-amber-400 text-white shadow-xs"
                            : "bg-[#7045D8] text-white shadow-xs"
                          : "border-2 border-slate-300 dark:border-purple-400/40 bg-white dark:bg-transparent"
                      }`}
                    >
                      {isSelected && <Check size={12} strokeWidth={3.5} />}
                    </div>

                    {/* Plan Name & Price */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-slate-900 dark:text-white tracking-tight truncate">
                          {displayTitle}
                        </span>
                        {strikePrice && (
                          <span className="text-[11px] line-through text-slate-400 dark:text-purple-300/50">
                            {strikePrice}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-purple-200/70 mt-0.5">
                        {subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Price & Highlight Badge */}
                  <div className="flex flex-col items-end shrink-0 gap-1">
                    <div className="text-base font-black text-[#7045D8] dark:text-amber-400 font-mono">
                      ₹{plan.amount}
                    </div>
                    {badgeLabel && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                          isBestValue
                            ? "bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-xs"
                            : "bg-[#7045D8]/10 text-[#7045D8] dark:bg-purple-900/50 dark:text-purple-200 border border-[#7045D8]/20"
                        }`}
                      >
                        {badgeLabel}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4 Core VIP Highlights */}
          <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-[#17112E] border border-slate-200/80 dark:border-[#31275E]/80 mb-4 z-10">
            <div className="space-y-2">
              {[
                { icon: CheckCircle2, text: "20,000+ Previous Year Questions (सम्पूर्ण हल सहित)" },
                { icon: ShieldCheck, text: "100% विज्ञापन-मुक्त (Ad-Free) अध्ययन अनुभव" },
                { icon: Zap, text: "Disha AI Tutor 24×7 व Live 1v1 बैटल अनलॉक" },
                { icon: Sparkles, text: "स्टेट मेरिट रैंक व असीमित PDF एक्सपोर्ट" },
              ].map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div key={idx} className="flex items-center gap-2.5">
                    <div className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Icon size={11} strokeWidth={2.5} />
                    </div>
                    <span className="text-[11.5px] font-bold text-slate-700 dark:text-purple-100 leading-tight">
                      {item.text}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Feedback & Status Alert or Active VIP Banner */}
          {premium.isPremium && (
            <div className={`mb-4 p-3.5 rounded-2xl text-xs font-medium flex items-center gap-2.5 z-10 ${
              isAlreadyActiveAndLocked
                ? "bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                : "bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200"
            }`}>
              <CheckCircle2 className={`w-4 h-4 shrink-0 ${isAlreadyActiveAndLocked ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`} />
              <div className="leading-snug">
                <span className="font-bold">
                  {isAlreadyActiveAndLocked
                    ? "आपका प्रीमियम प्लान सक्रिय है!"
                    : "नवीनीकरण उपलब्ध (Renewal Window Open)"}
                </span>
                <p className="text-[11px] text-slate-600 dark:text-inherit opacity-90 mt-0.5">
                  सक्रिय: {premium.expiresAt ? new Date(premium.expiresAt).toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric" }) : "Active"} ({premium.daysLeft} दिन शेष)।
                  {isAlreadyActiveAndLocked
                    ? ` प्लान समाप्ति से ${premium.renewalWindowDays} दिन पहले रिन्यूअल उपलब्ध होगा।`
                    : " आप अभी अपने प्लान को आगे बढ़ा सकते हैं।"}
                </p>
              </div>
            </div>
          )}

          {(error || (message && status !== "idle" && status !== "verifying" && status !== "ready_to_pay")) && (
            <div
              className={`mb-4 p-3 rounded-2xl text-xs font-medium flex items-center gap-2 z-10 ${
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

          {/* Prominent Full-Width Subscription CTA Button */}
          <div className="w-full z-10 mt-auto">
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
                <div className="p-4 rounded-2xl bg-purple-50/95 dark:bg-[#7045D8]/20 border border-purple-200 dark:border-[#7045D8]/40 backdrop-blur-sm text-center space-y-2 shadow-xs">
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
                <div className="text-center mt-0.5">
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
                    className="text-[11px] text-slate-400 hover:text-slate-600 dark:text-purple-300/60 dark:hover:text-purple-200 transition-colors cursor-pointer"
                  >
                    रद्द करें या दोबारा प्रयास करें
                  </button>
                </div>
              </div>
            ) : status === "ready_to_pay" ? (
              <div className="flex flex-col gap-2 w-full">
                <div className="p-4 rounded-2xl bg-purple-50/95 dark:bg-gradient-to-br dark:from-[#7045D8]/30 dark:to-purple-900/40 border border-purple-200 dark:border-purple-400/40 backdrop-blur-md text-center space-y-2.5 shadow-md">
                  <div className="flex items-center justify-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                    <span>पेमेंट विंडो खुल चुकी है</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-purple-200/80">
                    UPI/कार्ड से भुगतान पूरा करने के बाद यहाँ वापस आएं।
                  </p>
                  <button
                    type="button"
                    onClick={handleVerifyPayment}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-xs sm:text-sm tracking-wide transition-all shadow-[0_4px_15px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2 cursor-pointer mt-1"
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
                <div className="text-center mt-0.5">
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
                    className="text-[11px] text-slate-400 hover:text-slate-600 dark:text-purple-300/60 dark:hover:text-purple-200 transition-colors cursor-pointer"
                  >
                    रद्द करें या दोबारा प्रयास करें
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handlePrimaryAction}
                disabled={isBusy || isAlreadyActiveAndLocked}
                className="w-full py-4 px-6 rounded-full bg-gradient-to-r from-[#7045D8] via-[#8553F2] to-amber-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-sm sm:text-base tracking-wide transition-all shadow-[0_4px_25px_rgba(112,69,216,0.35)] dark:shadow-[0_4px_25px_rgba(112,69,216,0.5)] border border-purple-300/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>कृपया प्रतीक्षा करें...</span>
                  </>
                ) : isAlreadyActiveAndLocked ? (
                  <span>प्रीमियम सक्रिय ({premium.daysLeft} दिन शेष)</span>
                ) : (
                  <>
                    <span>₹{selectedPlan?.amount} में VIP पास अनलॉक करें</span>
                    <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  </>
                )}
              </button>
            )}
            </motion.div>
            </AnimatePresence>

            {/* Trust & Security Micro Badges */}
            <div className="flex items-center justify-center gap-3.5 mt-3 text-[10.5px] text-slate-500 dark:text-purple-200/60 font-medium">
              <span className="flex items-center gap-1">
                <ShieldCheck size={13} className="text-emerald-500 dark:text-emerald-400" />
                <span>100% सुरक्षित</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Zap size={13} className="text-amber-500 dark:text-amber-400" />
                <span>तुरंत VIP सक्रिय</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Lock size={12} className="text-[#7045D8] dark:text-purple-300" />
                <span>Cashfree व UPI</span>
              </span>
            </div>

            {/* Optional subtle UPI QR option for students without card/app */}
            {gateway?.upi?.enabled && (
              <div className="text-center mt-2.5">
                <button
                  type="button"
                  onClick={() => setShowUpiModal(true)}
                  className="text-[11px] text-purple-600 hover:text-purple-800 dark:text-purple-300/50 dark:hover:text-purple-200 transition-colors cursor-pointer"
                >
                  Pay via UPI QR instead
                </button>
              </div>
            )}
          </div>

          {/* Terms of Use, Privacy Policy, Restore Links */}
          <div className="flex items-center justify-center gap-3 mt-4 text-[11px] text-slate-400 dark:text-purple-300/50 z-10">
            <button
              type="button"
              onClick={() => setLegalModal("terms")}
              className="hover:text-purple-700 dark:hover:text-purple-200 transition-colors cursor-pointer"
            >
              Terms of Use
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => setLegalModal("privacy")}
              className="hover:text-purple-700 dark:hover:text-purple-200 transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={handleRestore}
              disabled={isBusy}
              className="hover:text-purple-700 dark:hover:text-purple-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              Restore
            </button>
          </div>

          {/* Secondary UPI QR Overlay Sheet (Preserving UPI Backend Integration) */}
          {showUpiModal && (
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="absolute inset-0 bg-white/98 dark:bg-[#130E26]/98 border border-purple-200 dark:border-[#7045D8]/40 backdrop-blur-xl z-20 p-6 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <QrCode size={18} className="text-amber-500 dark:text-amber-400" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white tracking-wide">
                    UPI QR Payment
                  </span>
                </div>
                <button
                  onClick={() => setShowUpiModal(false)}
                  className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X size={14} />
                </button>
              </div>

              {upiLink && (
                <div className="flex flex-col items-center my-auto">
                  <img
                    src={generateUpiQrUrl(upiLink, 180)}
                    alt="UPI QR Code"
                    className="w-40 h-40 rounded-2xl bg-white p-2 shadow-lg mb-3 border border-purple-100 dark:border-transparent"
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
                        <CheckCircle2 size={13} className="text-emerald-500 dark:text-emerald-400" />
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
                  className="w-full px-4 py-3 rounded-full text-xs font-mono font-bold border border-purple-200 dark:border-[#7045D8]/40 bg-slate-50 dark:bg-[#1B1536] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-purple-300/40 focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleSubmitUtr}
                  disabled={isBusy || utr.trim().length < 6}
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#7045D8] to-amber-500 hover:brightness-110 text-white font-extrabold text-xs tracking-wide transition-all cursor-pointer disabled:opacity-50"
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
              className="absolute inset-0 bg-white/98 dark:bg-[#130E26]/98 border border-purple-200 dark:border-[#7045D8]/40 backdrop-blur-xl z-20 p-6 flex flex-col"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400 tracking-wide uppercase">
                  {legalModal === "terms" ? "Terms of Use" : "Privacy Policy"}
                </span>
                <button
                  onClick={() => setLegalModal("none")}
                  className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X size={14} />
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
                className="w-full py-3 mt-4 rounded-full bg-purple-100 hover:bg-purple-200 border border-purple-200 text-purple-900 dark:bg-[#7045D8]/20 dark:hover:bg-[#7045D8]/30 dark:border-[#7045D8]/40 dark:text-white font-bold text-xs cursor-pointer transition-colors"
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
