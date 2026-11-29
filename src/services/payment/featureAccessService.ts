import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { UserProfile } from "../../types";
import { loadUserProfile } from "../../utils/userProfileStorage";

export interface FeatureAccessRule {
  feature_key: string;
  title_hi: string;
  title_en: string;
  access_level: "free" | "premium";
  free_daily_limit: number | null; // null = unlimited, 0 = locked, >0 = daily limit
  is_enabled: boolean;
  sort_order: number;
}

export const DEFAULT_FEATURE_RULES: Record<string, FeatureAccessRule> = {
  ad_free: {
    feature_key: "ad_free",
    title_hi: "100% विज्ञापन-मुक्त अनुभव",
    title_en: "Ad-Free Experience",
    access_level: "premium",
    free_daily_limit: 0,
    is_enabled: true,
    sort_order: 1,
  },
  ai_tutor: {
    feature_key: "ai_tutor",
    title_hi: "दिशा AI ट्यूटर (24x7 डाउट सॉल्वर)",
    title_en: "Disha AI Tutor",
    access_level: "premium",
    free_daily_limit: 3,
    is_enabled: true,
    sort_order: 2,
  },
  mock_tests: {
    feature_key: "mock_tests",
    title_hi: "RPSC व RSMSSB लाइव मॉक टेस्ट",
    title_en: "Full Mock Tests & Series",
    access_level: "premium",
    free_daily_limit: 1,
    is_enabled: true,
    sort_order: 3,
  },
  live_battle: {
    feature_key: "live_battle",
    title_hi: "1v1 लाइव क्विज़ मुकाबला",
    title_en: "1v1 Live Quiz Battle",
    access_level: "premium",
    free_daily_limit: 2,
    is_enabled: true,
    sort_order: 4,
  },
  pyq_solutions: {
    feature_key: "pyq_solutions",
    title_hi: "विस्तृत प्रश्न हल व शॉर्ट ट्रिक्स",
    title_en: "PYQ Detailed Solutions",
    access_level: "premium",
    free_daily_limit: 5,
    is_enabled: true,
    sort_order: 5,
  },
  state_merit_rank: {
    feature_key: "state_merit_rank",
    title_hi: "All-Rajasthan मेरिट रैंकिंग व परसेंटाइल",
    title_en: "State Merit Rank & Analysis",
    access_level: "premium",
    free_daily_limit: 0,
    is_enabled: true,
    sort_order: 6,
  },
  pdf_export: {
    feature_key: "pdf_export",
    title_hi: "PDF टेस्ट पेपर डाउनलोड व एक्सपोर्ट",
    title_en: "PDF Test Paper Export",
    access_level: "premium",
    free_daily_limit: 0,
    is_enabled: true,
    sort_order: 7,
  },
  mistake_bank: {
    feature_key: "mistake_bank",
    title_hi: "मिस्टेक बैंक (गलत प्रश्नों का स्मार्ट रिवीज़न)",
    title_en: "Mistake Bank Auto-Revision",
    access_level: "premium",
    free_daily_limit: 3,
    is_enabled: true,
    sort_order: 8,
  },
  omr_scanner: {
    feature_key: "omr_scanner",
    title_hi: "स्मार्ट OMR शीट स्कैनर",
    title_en: "Smart OMR Sheet Scanner",
    access_level: "free",
    free_daily_limit: null,
    is_enabled: true,
    sort_order: 9,
  },
  custom_test: {
    feature_key: "custom_test",
    title_hi: "कस्टम टेस्ट क्रिएटर",
    title_en: "Custom Test Generator",
    access_level: "free",
    free_daily_limit: null,
    is_enabled: true,
    sort_order: 10,
  },
};

const STORAGE_KEY_FEATURES = "disha_feature_access_rules_v1";
const STORAGE_KEY_USAGE_PREFIX = "disha_usage_";

// In-memory cache
let inMemoryRules: Record<string, FeatureAccessRule> = { ...DEFAULT_FEATURE_RULES };

export function getLocalFeatureRules(): Record<string, FeatureAccessRule> {
  if (typeof window === "undefined") return inMemoryRules;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FEATURES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        inMemoryRules = { ...DEFAULT_FEATURE_RULES, ...parsed };
        return inMemoryRules;
      }
    }
  } catch {}
  return inMemoryRules;
}

export async function fetchFeatureRulesFromCloud(): Promise<Record<string, FeatureAccessRule>> {
  if (!isSupabaseConfigured()) return getLocalFeatureRules();
  try {
    const { data, error } = await supabase
      .from("feature_access")
      .select("*")
      .order("sort_order", { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      const map: Record<string, FeatureAccessRule> = {};
      for (const row of data) {
        map[row.feature_key] = row as FeatureAccessRule;
      }
      inMemoryRules = { ...DEFAULT_FEATURE_RULES, ...map };
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY_FEATURES, JSON.stringify(inMemoryRules));
        window.dispatchEvent(new CustomEvent("disha_features_updated", { detail: inMemoryRules }));
      }
      return inMemoryRules;
    }
  } catch (err) {
    console.warn("[featureAccess] Failed to fetch feature rules:", err);
  }
  return getLocalFeatureRules();
}

export async function saveFeatureRuleToCloud(
  rule: FeatureAccessRule
): Promise<{ success: boolean; error?: string }> {
  inMemoryRules[rule.feature_key] = { ...rule };
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_KEY_FEATURES, JSON.stringify(inMemoryRules));
    window.dispatchEvent(new CustomEvent("disha_features_updated", { detail: inMemoryRules }));
  }

  if (!isSupabaseConfigured()) return { success: true };

  try {
    const { error } = await supabase.from("feature_access").upsert({
      feature_key: rule.feature_key,
      title_hi: rule.title_hi,
      title_en: rule.title_en,
      access_level: rule.access_level,
      free_daily_limit: rule.free_daily_limit,
      is_enabled: rule.is_enabled,
      sort_order: rule.sort_order,
      updated_at: new Date().toISOString(),
    }, { onConflict: "feature_key" });

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update feature access" };
  }
}

/** Check local daily usage */
export function getLocalFeatureUsage(featureKey: string): number {
  if (typeof window === "undefined") return 0;
  const today = new Date().toISOString().split("T")[0];
  const key = `${STORAGE_KEY_USAGE_PREFIX}${featureKey}_${today}`;
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

/** Increment daily usage */
export async function trackFeatureUsage(featureKey: string, userId?: string | null): Promise<number> {
  const today = new Date().toISOString().split("T")[0];
  const storageKey = `${STORAGE_KEY_USAGE_PREFIX}${featureKey}_${today}`;
  const current = getLocalFeatureUsage(featureKey);
  const next = current + 1;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {}
  }

  // Also sync to cloud if authenticated
  if (isSupabaseConfigured() && userId) {
    try {
      Promise.resolve(supabase.rpc("increment_feature_usage", { p_feature_key: featureKey })).catch(() => {});
    } catch {}
  }

  return next;
}

export interface AccessCheckResult {
  allowed: boolean;
  reason?: "premium" | "free_unlimited" | "daily_limit_available" | "daily_limit_exceeded" | "locked_premium_only" | "disabled";
  freeDailyLimit?: number | null;
  usedToday?: number;
  remainingToday?: number;
  rule?: FeatureAccessRule;
}

/** Central synchronous access evaluation */
export function canAccess(
  featureKey: string,
  userProfile?: UserProfile | null
): AccessCheckResult {
  const profile = userProfile || loadUserProfile();
  const isPremium = Boolean(profile?.isPremium);

  // 1. Premium users are ALWAYS allowed
  if (isPremium) {
    return { allowed: true, reason: "premium" };
  }

  const rules = getLocalFeatureRules();
  const rule = rules[featureKey] || DEFAULT_FEATURE_RULES[featureKey];

  // If rule does not exist, default allow
  if (!rule) {
    return { allowed: true, reason: "free_unlimited" };
  }

  // If feature is disabled globally
  if (!rule.is_enabled) {
    return { allowed: false, reason: "disabled", rule };
  }

  // If feature is configured as FREE
  if (rule.access_level === "free") {
    return { allowed: true, reason: "free_unlimited", rule };
  }

  // Feature is PREMIUM:
  // If free_daily_limit is 0 or null and access_level is premium -> Fully locked
  if (rule.free_daily_limit === 0 || rule.free_daily_limit === null) {
    return {
      allowed: false,
      reason: "locked_premium_only",
      freeDailyLimit: 0,
      usedToday: 0,
      remainingToday: 0,
      rule,
    };
  }

  // If free_daily_limit > 0, check usage today
  const usedToday = getLocalFeatureUsage(featureKey);
  if (usedToday < rule.free_daily_limit) {
    return {
      allowed: true,
      reason: "daily_limit_available",
      freeDailyLimit: rule.free_daily_limit,
      usedToday,
      remainingToday: rule.free_daily_limit - usedToday,
      rule,
    };
  }

  // Daily limit exhausted
  return {
    allowed: false,
    reason: "daily_limit_exceeded",
    freeDailyLimit: rule.free_daily_limit,
    usedToday,
    remainingToday: 0,
    rule,
  };
}
