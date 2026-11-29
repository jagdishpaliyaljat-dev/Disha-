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
  DEFAULT_PREMIUM_PLANS,
  fetchPaymentGatewayConfigFromCloud,
} from "../../services/payment/premiumConfigService";
import {
  initiateCashfreePayment,
  openCashfreeCheckoutUrl,
  verifyCashfreeOrder,
  verifyCashfreeSubscription,
  triggerSuccessCelebration,
} from "../../services/payment/cashfreeService";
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
  // Retrieve available plans or fall back to default structured trio
  const rawPlans = useMemo<AdminPremiumPlan[]>(() => {
    const active = getActivePremiumPlans();
    if (active && active.length > 0) return active;
    return DEFAULT_PREMIUM_PLANS.filter((p) =>
      ["monthly", "yearly", "lifetime"].includes(p.id)
    );
  }, [isOpen]);

  // Ensure we present exactly 3 clean plans matching the reference structure
  const displayPlans = useMemo(() => {
    if (rawPlans.length >= 3) return rawPlans.slice(0, 3);
    const defaults = DEFAULT_PREMIUM_PLANS.filter((p) =>
      ["monthly", "yearly", "lifetime"].includes(p.id)
    );
    const combined = [...rawPlans];
    for (const d of defaults) {
      if (combined.length < 3 && !combined.some((p) => p.id === d.id)) {
        combined.push(d);
      }
    }
    return combined;
  }, [rawPlans]);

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

  // Secondary UPI QR modal state
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [utr, setUtr] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [upiOrderId, setUpiOrderId] = useState("");

  // Legal overlay view
  const [legalModal, setLegalModal] = useState<"none" | "terms" | "privacy">("none");

  const selectedPlan =
    displayPlans.find((p) => p.id === selectedPlanId) || displayPlans[0] || null;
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

  // Reset state on open
  useEffect(() => {
    if (!isOpen) return;
    setStatus("idle");
    setMessage("");
    setError("");
    setCashfreeOrderId("");
    setCashfreeSubscriptionId("");
    setCashfreeIsAutoPay(false);
    setSelectedPlanId(defaultSelectedId);
    setShowUpiModal(false);
    setLegalModal("none");
    setUtr("");
    setUpiOrderId("");
    fetchPaymentGatewayConfigFromCloud().then(setGateway).catch(() => {});
  }, [isOpen, defaultSelectedId]);

  if (!isOpen) return null;

  const handleDismiss = () => {
    if (isBusy) return;
    triggerHaptic("light");
    playClickSound();
    onClose();
  };

  // Primary Action: Cashfree Payment or Verify
  const handlePrimaryAction = async () => {
    if (isBusy) return;

    // If currently awaiting user return / verification
    if (status === "ready_to_pay" && (cashfreeOrderId || cashfreeSubscriptionId)) {
      handleVerifyPayment();
      return;
    }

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
          setMessage(msg || "सुरक्षित पेमेंट विंडो खुल रही है...");
        }
        if (s === "verifying") {
          setStatus("verifying");
          setMessage(msg || "भुगतान सत्यापित किया जा रहा है...");
        }
        if (s === "failed") {
          setStatus("failed");
          setError(msg || "पेमेंट शुरू नहीं हो सका।");
        }
      }
    );

    if (!res.success) {
      setStatus("failed");
      setError(res.error || "पेमेंट शुरू नहीं हो सका। कृपया पुनः प्रयास करें।");
      triggerHaptic("warning");
      return;
    }

    if (res.orderId) setCashfreeOrderId(res.orderId);
    if (res.checkoutUrl) setLastCheckoutUrl(res.checkoutUrl);
    setCashfreeSubscriptionId(res.subscriptionId || "");
    setCashfreeIsAutoPay(Boolean(res.isAutoPay));
    setStatus("ready_to_pay");
  };

  // Verification
  const handleVerifyPayment = async () => {
    if (!cashfreeOrderId && !cashfreeSubscriptionId) return;
    triggerHaptic("medium");
    setStatus("verifying");
    setError("");
    setMessage("Cashfree से भुगतान की पुष्टि की जा रही है...");

    const res =
      cashfreeIsAutoPay && cashfreeSubscriptionId
        ? await verifyCashfreeSubscription(cashfreeSubscriptionId)
        : await verifyCashfreeOrder(cashfreeOrderId);

    if (res.success || res.isPremium) {
      setStatus("success");
      setMessage("VIP पास सक्रिय हो गया! 🎉");
      triggerHaptic("success");
      setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 1600);
    } else {
      setStatus("failed");
      setError(
        res.error || "भुगतान अभी प्राप्त नहीं हुआ। कृपया कुछ सेकंड बाद पुनः जांचें।"
      );
      triggerHaptic("warning");
    }
  };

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
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="relative w-full max-w-[400px] min-h-[580px] bg-gradient-to-b from-[#261552] via-[#1B1536] to-[#130E26] text-white rounded-[36px] border border-[#7045D8]/30 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85),0_0_50px_rgba(112,69,216,0.25)] overflow-hidden flex flex-col p-6 sm:p-7 select-none"
        >
          {/* Subtle cosmic ambient background glow with Disha Purple & Gold */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 bg-[#7045D8]/30 rounded-full blur-[80px] pointer-events-none" />
          <div className="absolute top-1/3 -right-20 w-48 h-48 bg-amber-500/15 rounded-full blur-[70px] pointer-events-none" />

          {/* Top Bar: Centered title with right close button */}
          <div className="relative flex items-center justify-between w-full mb-6 z-10">
            <div className="w-8" />
            <h1 className="text-sm font-semibold tracking-wide text-purple-100/90">
              Pricing
            </h1>
            <button
              onClick={handleDismiss}
              disabled={isBusy}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 active:scale-90 text-white/80 hover:text-white flex items-center justify-center transition-all cursor-pointer disabled:opacity-40"
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>

          {/* Hero Headline & Subtitle */}
          <div className="text-center px-2 mb-6 z-10">
            <h2 className="text-2xl sm:text-[27px] font-bold text-white tracking-tight leading-tight">
              Get unlimited
            </h2>
            <p className="text-sm sm:text-[15px] text-purple-200/80 font-normal mt-1 leading-snug">
              access to all features
            </p>
          </div>

          {/* 3 Subscription Plan Options Card */}
          <div className="w-full rounded-2xl sm:rounded-3xl bg-[#130E26]/90 border border-[#7045D8]/30 backdrop-blur-xl shadow-2xl divide-y divide-[#7045D8]/20 overflow-hidden mb-6 z-10">
            {displayPlans.map((plan) => {
              const isSelected = plan.id === selectedPlan?.id;
              const isBestValue =
                plan.id === "yearly" ||
                plan.isPopular ||
                /बेस्ट|बेस्ट वैल्यू|best\s*value/i.test(plan.tag || "");

              // Format title & periodic price
              let displayTitle = plan.name;
              let displayPrice = `₹${plan.amount}`;
              if (plan.id === "monthly") {
                displayTitle = "Monthly";
                displayPrice = `₹${plan.amount} / month`;
              } else if (plan.id === "yearly") {
                displayTitle = "Yearly";
                displayPrice = `₹${plan.amount} / year`;
              } else if (plan.id === "lifetime") {
                displayTitle = "Lifetime Pass";
                displayPrice = `₹${plan.amount} one-time`;
              } else if (plan.duration) {
                displayPrice = `₹${plan.amount} / ${plan.duration}`;
              }

              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    playClickSound();
                    setSelectedPlanId(plan.id);
                    setStatus("idle");
                    setError("");
                  }}
                  disabled={isBusy}
                  className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-50 ${
                    isSelected ? "bg-[#7045D8]/15" : "hover:bg-[#7045D8]/5"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    {/* Checkbox indicator */}
                    <div
                      className={`w-5 h-5 rounded-[6px] flex items-center justify-center transition-all shrink-0 ${
                        isSelected
                          ? "bg-gradient-to-br from-[#7045D8] to-[#5B32BF] text-white border border-[#A78BFA]/50 shadow-xs"
                          : "border border-purple-300/30"
                      }`}
                    >
                      {isSelected && <Check size={13} strokeWidth={3.5} />}
                    </div>

                    {/* Plan Name & Price */}
                    <div>
                      <div className="text-sm font-semibold text-white tracking-wide">
                        {displayTitle}
                      </div>
                      <div className="text-[12px] text-purple-200/60 font-normal mt-0.5">
                        {displayPrice}
                      </div>
                    </div>
                  </div>

                  {/* Highlight Badge */}
                  {isBestValue && (
                    <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black tracking-wider uppercase text-amber-950 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 shadow-[0_2px_12px_rgba(245,158,11,0.5)] shrink-0">
                      BEST VALUE
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* "What's included" Benefits Section */}
          <div className="w-full mb-6 z-10">
            <div className="text-[11px] font-bold text-amber-400/90 tracking-wider uppercase mb-3">
              What&apos;s included
            </div>
            <div className="space-y-2.5">
              {WHAT_IS_INCLUDED.map((item, idx) => (
                <div key={idx} className="flex items-start gap-3">
                  <Check
                    size={14}
                    strokeWidth={3}
                    className="text-amber-400 shrink-0 mt-0.5"
                  />
                  <span className="text-xs text-purple-100/90 font-medium leading-relaxed">
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Feedback & Status Alert */}
          {(error || (message && status !== "idle")) && (
            <div
              className={`mb-4 p-3 rounded-2xl text-xs font-medium flex items-center gap-2 z-10 ${
                error
                  ? "bg-rose-500/15 border border-rose-500/30 text-rose-300"
                  : "bg-[#7045D8]/20 border border-[#7045D8]/30 text-purple-100"
              }`}
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-400" />
              ) : error ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              )}
              <span className="leading-snug">{error || message}</span>
            </div>
          )}

          {/* Prominent Full-Width Subscription CTA Button */}
          <div className="w-full z-10 mt-auto">
            {status === "ready_to_pay" && (cashfreeOrderId || cashfreeSubscriptionId) ? (
              <div className="flex flex-col gap-2 w-full">
                {lastCheckoutUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("medium");
                      playClickSound();
                      openCashfreeCheckoutUrl(lastCheckoutUrl);
                    }}
                    className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-emerald-500 via-teal-600 to-indigo-600 hover:brightness-110 active:scale-[0.98] text-white font-black text-sm sm:text-base tracking-wide transition-all shadow-[0_4px_20px_rgba(16,185,129,0.35)] border border-emerald-300/30 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4 text-white" />
                    <span>पेमेंट पेज खोलें (Open Payment Page)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleVerifyPayment}
                  disabled={isBusy}
                  className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#7045D8] via-[#8553F2] to-amber-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-sm sm:text-base tracking-wide transition-all shadow-[0_4px_25px_rgba(112,69,216,0.5)] border border-purple-300/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>सत्यापित हो रहा है...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4 text-white" />
                      <span>भुगतान सत्यापित करें (Verify)</span>
                    </>
                  )}
                </button>
                <div className="text-center mt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStatus("idle");
                      setCashfreeOrderId("");
                      setCashfreeSubscriptionId("");
                      setLastCheckoutUrl("");
                      setMessage("");
                      setError("");
                    }}
                    className="text-[11px] text-purple-300/60 hover:text-purple-200 transition-colors cursor-pointer"
                  >
                    अन्य प्लान चुनें या दोबारा प्रयास करें
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handlePrimaryAction}
                disabled={isBusy}
                className="w-full py-4 px-6 rounded-full bg-gradient-to-r from-[#7045D8] via-[#8553F2] to-amber-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-sm sm:text-base tracking-wide transition-all shadow-[0_4px_25px_rgba(112,69,216,0.5)] border border-purple-300/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>कृपया प्रतीक्षा करें...</span>
                  </>
                ) : (
                  <span>Get Full Access</span>
                )}
              </button>
            )}

            {/* Optional subtle UPI QR option for students without card/app */}
            {gateway?.upi?.enabled && (
              <div className="text-center mt-2.5">
                <button
                  type="button"
                  onClick={() => setShowUpiModal(true)}
                  className="text-[11px] text-purple-300/50 hover:text-purple-200 transition-colors cursor-pointer"
                >
                  Pay via UPI QR instead
                </button>
              </div>
            )}
          </div>

          {/* Terms of Use, Privacy Policy, Restore Links */}
          <div className="flex items-center justify-center gap-3 mt-4 text-[11px] text-purple-300/50 z-10">
            <button
              type="button"
              onClick={() => setLegalModal("terms")}
              className="hover:text-purple-200 transition-colors cursor-pointer"
            >
              Terms of Use
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => setLegalModal("privacy")}
              className="hover:text-purple-200 transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={handleRestore}
              disabled={isBusy}
              className="hover:text-purple-200 transition-colors cursor-pointer disabled:opacity-50"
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
              className="absolute inset-0 bg-[#130E26]/98 border border-[#7045D8]/40 backdrop-blur-xl z-20 p-6 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <QrCode size={18} className="text-amber-400" />
                  <span className="text-xs font-bold text-white tracking-wide">
                    UPI QR Payment
                  </span>
                </div>
                <button
                  onClick={() => setShowUpiModal(false)}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              {upiLink && (
                <div className="flex flex-col items-center my-auto">
                  <img
                    src={generateUpiQrUrl(upiLink, 180)}
                    alt="UPI QR Code"
                    className="w-40 h-40 rounded-2xl bg-white p-2 shadow-lg mb-3"
                    loading="lazy"
                  />
                  <div className="flex items-center gap-2 bg-[#7045D8]/20 border border-[#7045D8]/40 px-3 py-1.5 rounded-xl mb-1">
                    <span className="text-xs font-mono text-white/90">
                      {gateway?.upi?.upiId}
                    </span>
                    <button
                      type="button"
                      onClick={copyUpiId}
                      className="p-1 text-purple-300 hover:text-white cursor-pointer"
                      title="Copy UPI ID"
                    >
                      {copiedUpi ? (
                        <CheckCircle2 size={13} className="text-emerald-400" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  </div>
                  <span className="text-[11px] text-purple-200/60">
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
                  className="w-full px-4 py-3 rounded-full text-xs font-mono font-bold border border-[#7045D8]/40 bg-[#1B1536] text-white placeholder-purple-300/40 focus:outline-hidden focus:border-amber-400"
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
                  <p className="text-[10px] text-emerald-400 text-center font-medium">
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
              className="absolute inset-0 bg-[#130E26]/98 border border-[#7045D8]/40 backdrop-blur-xl z-20 p-6 flex flex-col"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold text-amber-400 tracking-wide uppercase">
                  {legalModal === "terms" ? "Terms of Use" : "Privacy Policy"}
                </span>
                <button
                  onClick={() => setLegalModal("none")}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="overflow-y-auto text-xs text-purple-100/80 space-y-3 pr-1 my-auto leading-relaxed max-h-[400px]">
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
                className="w-full py-3 mt-4 rounded-full bg-[#7045D8]/20 hover:bg-[#7045D8]/30 border border-[#7045D8]/40 text-white font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </motion.div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default PremiumUpgradeModal;
