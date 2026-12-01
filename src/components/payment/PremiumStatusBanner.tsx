import React from "react";
import { Crown, CheckCircle2, Clock, AlertTriangle, Loader2, Sparkles } from "lucide-react";
import { usePremium } from "../../hooks/usePremium";
import { UserProfile } from "../../types";

export interface PremiumStatusBannerProps {
  userProfile?: UserProfile | null;
  onOpenPaywall?: () => void;
  compact?: boolean;
}

/**
 * Consistent subscription status banner backed by the single SubscriptionContext/usePremium source of truth.
 * Never falsely displays "Free" while subscription verification is still loading.
 */
export const PremiumStatusBanner: React.FC<PremiumStatusBannerProps> = ({
  userProfile,
  onOpenPaywall,
  compact = false,
}) => {
  const premium = usePremium(userProfile);

  if (premium.isLoading) {
    return (
      <div className="p-3 rounded-2xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#1B1536] flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-violet-500 shrink-0" />
        <span>सब्सक्रिप्शन स्थिति सत्यापित की जा रही है...</span>
      </div>
    );
  }

  const expiryLabel = premium.expiresAt
    ? new Date(premium.expiresAt).toLocaleDateString("hi-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  if (premium.isPremium) {
    const isExpiring = premium.state === "EXPIRING" || premium.isInRenewalWindow;
    return (
      <div
        className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
          isExpiring
            ? "bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-100"
            : "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-100"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {isExpiring ? (
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <span>{premium.planName || "VIP Pass"}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white/60 dark:bg-black/20">
                {premium.state || "ACTIVE"}
              </span>
            </div>
            {!compact && (
              <p className="text-[11px] opacity-85 truncate">
                {expiryLabel ? `मान्य: ${expiryLabel} (${premium.daysLeft} दिन शेष)` : "सभी पात्र प्रीमियम सुविधाएं अनलॉक हैं"}
              </p>
            )}
          </div>
        </div>
        {onOpenPaywall && (
          <button
            type="button"
            onClick={onOpenPaywall}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-xs font-bold shadow-xs shrink-0 cursor-pointer"
          >
            {isExpiring ? "रिन्यू करें" : "विवरण"}
          </button>
        )}
      </div>
    );
  }

  const stateHint =
    premium.state === "PENDING"
      ? "भुगतान की पुष्टि लंबित है — सत्यापन पूर्ण होते ही VIP अनलॉक होगा।"
      : premium.state === "EXPIRED"
        ? "आपका पिछला VIP पास समाप्त हो गया है। पुनः अनलॉक करने के लिए रिन्यू करें।"
        : premium.state === "PAYMENT_FAILED"
          ? "पिछला भुगतान असफल रहा। आप पुनः प्रयास कर सकते हैं।"
          : "मुफ़्त प्लान सक्रिय है — सभी VIP टेस्ट व AI ट्यूटर अनलॉक करें।";

  return (
    <div className="p-3.5 rounded-2xl border border-violet-200 dark:border-[#31275E] bg-gradient-to-r from-violet-50 to-amber-50 dark:from-[#1B1536] dark:to-[#241B4B] flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        {premium.state === "PAYMENT_FAILED" || premium.state === "EXPIRED" ? (
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
        ) : (
          <Crown className="w-4 h-4 text-violet-600 dark:text-amber-400 shrink-0" />
        )}
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>Free Student Plan</span>
            {premium.state && premium.state !== "FREE" && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                {premium.state}
              </span>
            )}
          </div>
          {!compact && <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{stateHint}</p>}
        </div>
      </div>
      {onOpenPaywall && (
        <button
          type="button"
          onClick={onOpenPaywall}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#7045D8] to-amber-500 text-white text-xs font-bold shadow-xs shrink-0 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>अपग्रेड</span>
        </button>
      )}
    </div>
  );
};
