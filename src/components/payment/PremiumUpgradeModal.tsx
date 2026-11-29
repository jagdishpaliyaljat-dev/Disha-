import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Sparkles,
  CheckCircle2,
  GraduationCap,
  BookOpen,
  Target,
  TrendingUp,
  FileText,
  Users,
  ArrowRight,
  ShieldCheck,
  Crown,
  CreditCard,
  QrCode,
  Loader2,
  AlertTriangle,
  Copy,
  RefreshCw,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { UserProfile } from "../../types";
import { triggerHaptic, playClickSound } from "../../utils/audioFeedback";
import {
  AdminPremiumPlan,
  PaymentGatewayConfig,
  getActivePremiumPlans,
  isVipProgramEnabled,
  fetchPaymentGatewayConfigFromCloud,
} from "../../services/payment/premiumConfigService";
import {
  initiateCashfreePayment,
  verifyCashfreeOrder,
  verifyCashfreeSubscription,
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
  featureTrigger?: "ai_tutor" | "mock_tests" | "profile" | "general" | "pdf_export" | "live_battle" | "mistake_bank" | "state_merit_rank";
  onSuccess?: () => void;
  onOpenLogin?: () => void;
}

type PayMethod = "cashfree" | "upi";
type FlowStatus =
  | "idle"
  | "creating_order"
  | "ready_to_pay"
  | "verifying"
  | "awaiting_utr"
  | "submitted"
  | "success"
  | "failed";

const FEATURE_COPY: Record<string, string> = {
  ai_tutor: "Disha AI Tutor 24×7 का असीमित उपयोग करने के लिए VIP पास लें।",
  mock_tests: "सभी Mock Tests और Live Series अनलॉक करने के लिए VIP पास लें।",
  pdf_export: "PDF टेस्ट पेपर डाउनलोड करने के लिए VIP पास लें।",
  live_battle: "1v1 लाइव बैटल मोड खेलने के लिए VIP पास लें।",
  mistake_bank: "मिस्टेक बैंक और ऑटो-रिवीजन वॉल्ट अनलॉक करने के लिए VIP पास लें।",
  state_merit_rank: "राज्य-स्तरीय मेरिट रैंक देखने के लिए VIP पास लें।",
  profile: "अपना VIP पास एक्टिवेट करके सभी प्रीमियम फीचर्स अनलॉक करें।",
  general: "सभी प्रीमियम फीचर्स अनलॉक करने के लिए VIP पास लें।",
};

export const PremiumUpgradeModal: React.FC<PremiumUpgradeModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  featureTrigger = "general",
  onSuccess,
  onOpenLogin,
}) => {
  const vipEnabled = isVipProgramEnabled();
  const plans = useMemo<AdminPremiumPlan[]>(() => getActivePremiumPlans(), [isOpen, vipEnabled]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plans[0]?.id || "monthly");
  const [method, setMethod] = useState<PayMethod>("cashfree");
  const [gateway, setGateway] = useState<PaymentGatewayConfig | null>(null);
  const [status, setStatus] = useState<FlowStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [cashfreeOrderId, setCashfreeOrderId] = useState("");
  const [cashfreeSubscriptionId, setCashfreeSubscriptionId] = useState("");
  const [cashfreeIsAutoPay, setCashfreeIsAutoPay] = useState(false);
  const [upiOrderId, setUpiOrderId] = useState("");
  const [utr, setUtr] = useState("");
  const [copied, setCopied] = useState(false);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || plans[0] || null;
  const isBusy = status === "creating_order" || status === "verifying" || status === "submitted";

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isBusy) onClose();
    };
    if (isOpen) window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, isBusy]);

  // Auto-close when the app-level return handler confirms a successful payment.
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
    return () => window.removeEventListener("disha_subscription_updated", onSubscriptionUpdated);
  }, [isOpen, onSuccess, onClose]);

  // Reset transient state each time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    setStatus("idle");
    setMessage("");
    setError("");
    setCashfreeOrderId("");
    setCashfreeSubscriptionId("");
    setCashfreeIsAutoPay(false);
    setUpiOrderId("");
    setUtr("");
    setCopied(false);
    setMethod("cashfree");
    const first = getActivePremiumPlans()[0];
    if (first) setSelectedPlanId(first.id);
    fetchPaymentGatewayConfigFromCloud().then(setGateway).catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDismiss = () => {
    if (isBusy) return;
    triggerHaptic("light");
    playClickSound();
    onClose();
  };

  const handleCashfreePay = async () => {
    if (!selectedPlan) return;
    if (!currentUser?.id) {
      onOpenLogin?.();
      return;
    }
    triggerHaptic("medium");
    playClickSound();
    setError("");
    setStatus("creating_order");
    setMessage("सुरक्षित ऑर्डर बनाया जा रहा है...");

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
          setMessage(msg || "पेमेंट पेज खोला जा रहा है...");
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
      setError(res.error || "पेमेंट शुरू नहीं हो सका।");
      triggerHaptic("warning");
      return;
    }

    if (res.orderId) setCashfreeOrderId(res.orderId);
    setCashfreeSubscriptionId(res.subscriptionId || "");
    setCashfreeIsAutoPay(Boolean(res.isAutoPay));
    setStatus("ready_to_pay");
    setMessage("पेमेंट विंडो खुल गई है। भुगतान पूरा करके नीचे 'सत्यापित करें' दबाएं।");
  };

  const handleVerifyCashfree = async () => {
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
      setMessage("VIP पास सक्रिय हो गया!");
      triggerHaptic("success");
      setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 1600);
    } else {
      setStatus("failed");
      setError(res.error || "भुगतान अभी प्राप्त नहीं हुआ। कुछ देर बाद पुनः प्रयास करें।");
      triggerHaptic("warning");
    }
  };

  const handleStartUpi = () => {
    if (!selectedPlan) return;
    if (!currentUser?.id) {
      onOpenLogin?.();
      return;
    }
    triggerHaptic("light");
    setError("");
    setStatus("awaiting_utr");
    setMessage("QR स्कैन करके भुगतान करें, फिर UTR दर्ज करें।");
  };

  const handleSubmitUtr = async () => {
    if (!selectedPlan || !currentUser?.id) return;
    if (utr.trim().length < 6) {
      setError("कृपया मान्य UTR / Transaction ID दर्ज करें (कम से कम 6 अक्षर)।");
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
      setStatus("submitted");
      setMessage("आपका UTR एडमिन सत्यापन के लिए भेज दिया गया है। मंजूरी के बाद VIP अपने आप सक्रिय हो जाएगा।");
      triggerHaptic("success");
    } else {
      setStatus("failed");
      setError(res.error || "UTR सबमिट नहीं हो सका।");
      triggerHaptic("warning");
    }
  };

  const upiLink = selectedPlan && gateway?.upi?.upiId
    ? generateUpiDeepLink(gateway.upi.upiId, gateway.upi.payeeName, Number(selectedPlan.amount), selectedPlan.name)
    : "";

  const copyUpiId = async () => {
    if (!gateway?.upi?.upiId) return;
    try {
      await navigator.clipboard.writeText(gateway.upi.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const unlockedFeatures = [
    {
      icon: <GraduationCap className="w-5 h-5 text-emerald-500 shrink-0" />,
      title: "Disha AI Tutor 24×7",
      desc: "कठिन प्रश्नों का तत्काल समाधान और विस्तृत व्याख्या, असीमित उपयोग।",
    },
    {
      icon: <Target className="w-5 h-5 text-emerald-500 shrink-0" />,
      title: "सभी Mock Tests & Test Series",
      desc: "RPSC & RSMSSB के सभी आगामी व पिछले वर्षों के टेस्ट पेपर्स पूर्णतः अनलॉक।",
    },
    {
      icon: <TrendingUp className="w-5 h-5 text-emerald-500 shrink-0" />,
      title: "State-Level Merit Ranking",
      desc: "पूरे राजस्थान के हजारों अभ्यर्थियों के बीच अपनी वास्तविक रैंक और परसेंटाइल देखें।",
    },
    {
      icon: <BookOpen className="w-5 h-5 text-emerald-500 shrink-0" />,
      title: "मिस्टेक बैंक व रिवीजन वॉल्ट",
      desc: "गलत हुए प्रश्नों का ऑटो-रिवीजन और स्पेस रिपीटिशन बिना किसी रोकटोक।",
    },
    {
      icon: <FileText className="w-5 h-5 text-emerald-500 shrink-0" />,
      title: "PDF टेस्ट पेपर एक्सपोर्ट",
      desc: "प्रिंट-योग्य प्रश्न-पत्र और व्याख्या शीट कभी भी डाउनलोड करें।",
    },
    {
      icon: <Users className="w-5 h-5 text-emerald-500 shrink-0" />,
      title: "1v1 लाइव बैटल मोड",
      desc: "मित्रों और सहपाठियों के साथ रियल-टाइम क्विज़ मुकाबला असीमित खेलें।",
    },
  ];

  // ---------------------------------------------------------------- FREE MODE
  if (!vipEnabled || plans.length === 0) {
    return (
      <AnimatePresence>
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-lg bg-white dark:bg-[#130E26] rounded-3xl border border-emerald-500/30 dark:border-emerald-500/40 shadow-2xl overflow-hidden"
          >
            <div className="relative p-6 bg-gradient-to-br from-emerald-600 via-teal-600 to-[#7045D8] text-white overflow-hidden">
              <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
              <button
                onClick={handleDismiss}
                className="absolute top-4 right-4 p-2 rounded-full bg-black/20 hover:bg-black/30 text-white transition-all cursor-pointer"
                aria-label="Close"
              >
                <X size={18} />
              </button>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-[11px] font-black uppercase tracking-wider mb-3">
                <Sparkles size={13} className="text-amber-300" />
                <span>100% निःशुल्क शिक्षा पहल</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black leading-tight">
                दिशा PYQ सभी छात्रों के लिए आजीवन मुफ़्त है!
              </h2>
              <p className="text-xs sm:text-sm text-emerald-50 mt-1.5 font-medium leading-relaxed">
                कोई सब्सक्रिप्शन नहीं, कोई पेवॉल नहीं। राजस्थान के हर परीक्षार्थी को गुणवत्तापूर्ण तैयारी का पूरा अधिकार है।
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-3 max-h-[50vh] overflow-y-auto">
              <div className="flex items-center gap-2 mb-2 text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <ShieldCheck size={16} />
                <span>सभी सुविधाएं पूर्णतः अनलॉक हैं:</span>
              </div>
              {unlockedFeatures.map((feat, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30"
                >
                  <div className="p-2 rounded-xl bg-white dark:bg-[#1e1b38] shadow-xs">{feat.icon}</div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                      {feat.title}
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 inline" />
                    </h4>
                    <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5">{feat.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 sm:p-5 bg-slate-50 dark:bg-[#130f24] border-t border-slate-200 dark:border-stone-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-center sm:text-left">
                <div className="text-xs font-black text-emerald-600 dark:text-emerald-400">₹0 • आजीवन मुफ़्त</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">कोई शुल्क या रिन्यूअल नहीं लगेगा</div>
              </div>
              <button
                onClick={handleDismiss}
                className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs sm:text-sm shadow-lg shadow-emerald-600/30 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>अभ्यास शुरू करें</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </motion.div>
        </div>
      </AnimatePresence>
    );
  }

  // -------------------------------------------------------------- PAID MODE
  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-xl bg-white dark:bg-[#130E26] rounded-3xl border border-[#7045D8]/40 shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="relative p-5 sm:p-6 bg-gradient-to-br from-[#7045D8] via-[#5B32BF] to-[#2b1a5e] text-white overflow-hidden">
            <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-amber-400/20 rounded-full blur-2xl pointer-events-none" />
            <button
              onClick={handleDismiss}
              disabled={isBusy}
              className="absolute top-4 right-4 p-2 rounded-full bg-black/20 hover:bg-black/30 text-white transition-all cursor-pointer disabled:opacity-40"
              aria-label="Close"
            >
              <X size={18} />
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/30 backdrop-blur-md text-[11px] font-black uppercase tracking-wider mb-3">
              <Crown size={13} className="text-amber-300" />
              <span>Disha VIP Pass</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black leading-tight">
              सभी प्रीमियम फीचर्स अनलॉक करें
            </h2>
            <p className="text-xs sm:text-sm text-purple-100 mt-1.5 font-medium leading-relaxed">
              {FEATURE_COPY[featureTrigger] || FEATURE_COPY.general}
            </p>
          </div>

          <div className="p-5 sm:p-6 space-y-4 max-h-[62vh] overflow-y-auto">
            {/* Plan selector */}
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                प्लान चुनें
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {plans.map((plan) => {
                  const active = plan.id === selectedPlan?.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        setSelectedPlanId(plan.id);
                        setStatus("idle");
                        setError("");
                      }}
                      disabled={isBusy}
                      className={`relative text-left p-3.5 rounded-2xl border transition-all cursor-pointer disabled:opacity-60 ${
                        active
                          ? "border-[#7045D8] bg-[#7045D8]/5 dark:bg-[#7045D8]/15 ring-2 ring-[#7045D8]/30"
                          : "border-slate-200 dark:border-slate-700 hover:border-[#7045D8]/50"
                      }`}
                    >
                      {plan.tag && (
                        <span className="absolute -top-2 right-2 text-[9px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-black">
                          {plan.tag}
                        </span>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900 dark:text-white">
                          {plan.hindiName || plan.name}
                        </span>
                        {active && <CheckCircle2 className="w-4 h-4 text-[#7045D8] shrink-0" />}
                      </div>
                      <div className="flex items-baseline gap-1.5 mt-1">
                        <span className="text-lg font-black text-slate-900 dark:text-white">₹{plan.amount}</span>
                        {plan.originalAmount > plan.amount && (
                          <span className="text-[11px] text-slate-400 line-through">₹{plan.originalAmount}</span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">{plan.duration}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Payment method */}
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                भुगतान का तरीका
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMethod("cashfree");
                    setStatus("idle");
                    setError("");
                  }}
                  disabled={isBusy}
                  className={`p-3 rounded-2xl border flex items-center gap-2 cursor-pointer disabled:opacity-60 ${
                    method === "cashfree"
                      ? "border-[#7045D8] bg-[#7045D8]/5 dark:bg-[#7045D8]/15"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <CreditCard className="w-4 h-4 text-[#7045D8]" />
                  <span className="text-xs font-black text-slate-900 dark:text-white">Cashfree</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod("upi");
                    setStatus("idle");
                    setError("");
                  }}
                  disabled={isBusy || !gateway?.upi?.enabled}
                  className={`p-3 rounded-2xl border flex items-center gap-2 cursor-pointer disabled:opacity-40 ${
                    method === "upi"
                      ? "border-emerald-500 bg-emerald-500/5 dark:bg-emerald-950/20"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <QrCode className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-black text-slate-900 dark:text-white">UPI QR</span>
                </button>
              </div>
            </div>

            {/* Status / error */}
            {error && (
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            {message && !error && (
              <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-start gap-2">
                {isBusy ? (
                  <Loader2 className="w-4 h-4 shrink-0 mt-0.5 animate-spin text-[#7045D8]" />
                ) : status === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                )}
                <span>{message}</span>
              </div>
            )}

            {/* Cashfree action */}
            {method === "cashfree" && (
              <div className="space-y-2">
                {status !== "ready_to_pay" || !cashfreeOrderId ? (
                  <button
                    type="button"
                    onClick={handleCashfreePay}
                    disabled={isBusy || !selectedPlan}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#7045D8] to-[#5B32BF] hover:brightness-110 text-white font-black text-sm shadow-lg shadow-[#7045D8]/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                    <span>
                      {isBusy
                        ? "कृपया प्रतीक्षा करें..."
                        : `₹${selectedPlan?.amount ?? 0} का सुरक्षित भुगतान करें`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleVerifyCashfree}
                    className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm shadow-lg shadow-emerald-600/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>भुगतान सत्यापित करें</span>
                  </button>
                )}
                <p className="text-[10.5px] text-center text-slate-500 dark:text-slate-400">
                  UPI, Cards, NetBanking और Wallets — Cashfree द्वारा सुरक्षित
                </p>
              </div>
            )}

            {/* UPI action */}
            {method === "upi" && (
              <div className="space-y-3">
                {status === "idle" || status === "failed" ? (
                  <button
                    type="button"
                    onClick={handleStartUpi}
                    disabled={!gateway?.upi?.upiId}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white font-black text-sm shadow-lg shadow-emerald-600/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>UPI QR दिखाएं</span>
                  </button>
                ) : (
                  <>
                    {upiLink && (
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/30 flex flex-col items-center gap-2">
                        <img
                          src={generateUpiQrUrl(upiLink, 200)}
                          alt="UPI QR Code"
                          className="w-48 h-48 rounded-xl bg-white p-1"
                          loading="lazy"
                        />
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono font-black text-slate-800 dark:text-slate-200">
                            {gateway?.upi?.upiId}
                          </span>
                          <button
                            type="button"
                            onClick={copyUpiId}
                            className="p-1 rounded-lg text-slate-500 hover:text-emerald-600 cursor-pointer"
                            title="UPI ID कॉपी करें"
                          >
                            {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          ₹{selectedPlan?.amount} • {gateway?.upi?.payeeName}
                        </span>
                      </div>
                    )}

                    {status !== "submitted" ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={utr}
                          onChange={(e) => setUtr(e.target.value)}
                          placeholder="12 अंकों का UTR / Transaction ID"
                          className="w-full px-3.5 py-3 rounded-2xl text-xs font-mono font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={handleSubmitUtr}
                          className="w-full py-3 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-black text-xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>UTR सबमिट करें</span>
                        </button>
                        <p className="text-[10.5px] text-center text-slate-500 dark:text-slate-400">
                          भुगतान के बाद एडमिन UTR जांच करके VIP सक्रिय करेगा।
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold text-center">
                        UTR सबमिट हो गया{upiOrderId ? ` • Order ${upiOrderId.slice(-8)}` : ""}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {status === "success" && (
              <button
                type="button"
                onClick={() => {
                  onSuccess?.();
                  onClose();
                }}
                className="w-full py-3 rounded-2xl bg-emerald-600 text-white font-black text-sm cursor-pointer"
              >
                शुरू करें
              </button>
            )}

            <p className="text-[10px] text-center text-slate-400">
              भुगतान पूरा होने पर VIP पास तुरंत सक्रिय होगा। कोई छिपा शुल्क नहीं।
            </p>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default PremiumUpgradeModal;
