import React from "react";
import { Lock, Crown, Sparkles, ArrowRight } from "lucide-react";
import { canAccess, AccessCheckResult } from "../../services/payment/featureAccessService";
import { UserProfile } from "../../types";
import { triggerHaptic, playClickSound } from "../../utils/audioFeedback";

export interface PremiumGateProps {
  feature: string;
  userProfile?: UserProfile | null;
  children: React.ReactNode;
  fallback?: React.ReactNode;
  showInlinePrompt?: boolean;
}

export const PremiumGate: React.FC<PremiumGateProps> = ({
  feature,
  userProfile,
  children,
  fallback,
  showInlinePrompt = true,
}) => {
  const access: AccessCheckResult = canAccess(feature, userProfile);

  if (access.allowed) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  if (!showInlinePrompt) {
    return null;
  }

  const handleOpenPaywall = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic("medium");
    playClickSound();
    window.dispatchEvent(
      new CustomEvent("disha_open_premium_modal", {
        detail: { trigger: feature },
      })
    );
  };

  const title = access.rule?.title_hi || "प्रीमियम वीआईपी फ़ीचर";
  const isLimitExceeded = access.reason === "daily_limit_exceeded";

  return (
    <div
      onClick={handleOpenPaywall}
      className="relative overflow-hidden rounded-2xl border-2 border-amber-300 dark:border-amber-700 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-slate-900 dark:to-amber-950/40 p-6 shadow-md transition-transform active:scale-[0.99] cursor-pointer"
    >
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30">
          <Crown className="h-6 w-6" />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 dark:bg-amber-400/10 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
              <Lock className="h-3 w-3" /> VIP Pass
            </span>
            {isLimitExceeded && (
              <span className="inline-flex items-center rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                आज की मुफ़्त सीमा समाप्त ({access.usedToday}/{access.freeDailyLimit})
              </span>
            )}
          </div>
          <h4 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
            {title}
          </h4>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isLimitExceeded
              ? `आपने आज की मुफ़्त सीमा (${access.freeDailyLimit}) पूरी कर ली है। असीमित एक्सेस के लिए VIP पास अनलॉक करें।`
              : "यह फ़ीचर दिशा PYQ VIP पास का हिस्सा है। असीमित अभ्यास और बिना किसी विज्ञापन के अध्ययन के लिए अनलॉक करें।"}
          </p>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenPaywall}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:from-amber-600 hover:to-orange-600"
            >
              <Sparkles className="h-3.5 w-3.5" />
              अभी अनलॉक करें (मात्र ₹10 से)
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
