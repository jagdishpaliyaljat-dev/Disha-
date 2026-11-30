import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { UserProfile } from "../../types";
import { loadUserProfile } from "../../utils/userProfileStorage";
import {
  DEFAULT_FEATURE_MATRIX,
  getLocalFeatureMatrix,
  getLocalFreePlanConfig,
  saveFeatureMatrixRule,
} from "./planManagementService";
import type { FeatureMatrixRule } from "../../types/planManagement";

export interface FeatureAccessRule {
  feature_key: string;
  category?: string;
  title_hi: string;
  title_en: string;
  access_level: "free" | "premium" | "both" | "disabled";
  free_daily_limit: number | null; // null = unlimited, 0 = locked, >0 = daily limit
  daily_limit?: number | null;
  monthly_limit?: number | null;
  upgrade_required?: boolean;
  custom_lock_message?: string | null;
  is_enabled: boolean;
  sort_order: number;
}

// Convert DEFAULT_FEATURE_MATRIX into Record format for backward compatibility
export const DEFAULT_FEATURE_RULES: Record<string, FeatureAccessRule> = DEFAULT_FEATURE_MATRIX.reduce(
  (acc, item) => {
    acc[item.featureKey] = {
      feature_key: item.featureKey,
      category: item.category,
      title_hi: item.titleHi,
      title_en: item.titleEn,
      access_level: item.accessLevel as any,
      free_daily_limit: item.dailyLimit,
      daily_limit: item.dailyLimit,
      monthly_limit: item.monthlyLimit,
      upgrade_required: item.upgradeRequired,
      custom_lock_message: item.customLockMessage,
      is_enabled: item.isEnabled,
      sort_order: item.sortOrder,
    };
    return acc;
  },
  {} as Record<string, FeatureAccessRule>
);

const STORAGE_KEY_FEATURES = "disha_feature_access_rules_v1";
const STORAGE_KEY_USAGE_PREFIX = "disha_usage_";
const STORAGE_KEY_MONTHLY_PREFIX = "disha_m_usage_";

// In-memory cache
let inMemoryRules: Record<string, FeatureAccessRule> = { ...DEFAULT_FEATURE_RULES };
const inMemoryUsage: Record<string, number> = {};

export function setLocalFeatureRule(rule: FeatureAccessRule): void {
  inMemoryRules[rule.feature_key] = rule;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY_FEATURES, JSON.stringify(inMemoryRules));
    } catch {}
  }
}

export function getLocalFeatureRules(): Record<string, FeatureAccessRule> {
  const matrix = getLocalFeatureMatrix();
  const matrixMap: Record<string, FeatureAccessRule> = {};
  for (const item of matrix) {
    matrixMap[item.featureKey] = {
      feature_key: item.featureKey,
      category: item.category,
      title_hi: item.titleHi,
      title_en: item.titleEn,
      access_level: item.accessLevel as any,
      free_daily_limit: item.dailyLimit,
      daily_limit: item.dailyLimit,
      monthly_limit: item.monthlyLimit,
      upgrade_required: item.upgradeRequired,
      custom_lock_message: item.customLockMessage,
      is_enabled: item.isEnabled,
      sort_order: item.sortOrder,
    };
  }

  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_FEATURES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          inMemoryRules = { ...DEFAULT_FEATURE_RULES, ...parsed, ...matrixMap };
          return inMemoryRules;
        }
      }
    } catch {}
  }
  inMemoryRules = { ...DEFAULT_FEATURE_RULES, ...inMemoryRules, ...matrixMap };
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
        map[row.feature_key] = {
          feature_key: row.feature_key,
          category: row.category,
          title_hi: row.title_hi,
          title_en: row.title_en,
          access_level: row.access_level as any,
          free_daily_limit: row.daily_limit !== undefined ? row.daily_limit : row.free_daily_limit,
          daily_limit: row.daily_limit !== undefined ? row.daily_limit : row.free_daily_limit,
          monthly_limit: row.monthly_limit,
          upgrade_required: Boolean(row.upgrade_required),
          custom_lock_message: row.custom_lock_message,
          is_enabled: Boolean(row.is_enabled),
          sort_order: Number(row.sort_order ?? 0),
        };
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

  // Also bridge with planManagementService
  saveFeatureMatrixRule(
    {
      featureKey: rule.feature_key,
      category: (rule.category as any) || "general",
      titleHi: rule.title_hi,
      titleEn: rule.title_en,
      accessLevel: rule.access_level,
      dailyLimit: rule.daily_limit !== undefined ? rule.daily_limit : rule.free_daily_limit,
      monthlyLimit: rule.monthly_limit !== undefined ? rule.monthly_limit : null,
      upgradeRequired: Boolean(rule.upgrade_required),
      customLockMessage: rule.custom_lock_message || null,
      isEnabled: rule.is_enabled,
      sortOrder: rule.sort_order,
    },
    "admin"
  ).catch(() => {});

  if (!isSupabaseConfigured()) return { success: true };

  try {
    const { error } = await supabase.from("feature_access").upsert(
      {
        feature_key: rule.feature_key,
        category: rule.category || "general",
        title_hi: rule.title_hi,
        title_en: rule.title_en,
        access_level: rule.access_level,
        daily_limit: rule.daily_limit !== undefined ? rule.daily_limit : rule.free_daily_limit,
        monthly_limit: rule.monthly_limit !== undefined ? rule.monthly_limit : null,
        free_daily_limit: rule.daily_limit !== undefined ? rule.daily_limit : rule.free_daily_limit,
        upgrade_required: Boolean(rule.upgrade_required),
        custom_lock_message: rule.custom_lock_message || null,
        is_enabled: rule.is_enabled,
        sort_order: rule.sort_order,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "feature_key" }
    );

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update feature access" };
  }
}

/** Check local daily usage */
export function getLocalFeatureUsage(featureKey: string): number {
  const today = new Date().toISOString().split("T")[0];
  const key = `${STORAGE_KEY_USAGE_PREFIX}${featureKey}_${today}`;
  if (typeof localStorage !== "undefined") {
    try {
      const val = localStorage.getItem(key);
      if (val !== null && val !== undefined) return Number(val) || 0;
    } catch {}
  }
  return inMemoryUsage[key] || 0;
}

/** Check local monthly usage */
export function getLocalMonthlyUsage(featureKey: string): number {
  const month = new Date().toISOString().slice(0, 7); // YYYY-MM
  const key = `${STORAGE_KEY_MONTHLY_PREFIX}${featureKey}_${month}`;
  if (typeof localStorage !== "undefined") {
    try {
      const val = localStorage.getItem(key);
      if (val !== null && val !== undefined) return Number(val) || 0;
    } catch {}
  }
  return inMemoryUsage[key] || 0;
}

/** Increment daily and monthly usage */
export async function trackFeatureUsage(
  featureKey: string,
  userId?: string | null
): Promise<number> {
  const today = new Date().toISOString().split("T")[0];
  const month = new Date().toISOString().slice(0, 7);

  const dailyKey = `${STORAGE_KEY_USAGE_PREFIX}${featureKey}_${today}`;
  const monthlyKey = `${STORAGE_KEY_MONTHLY_PREFIX}${featureKey}_${month}`;

  const currentDaily = getLocalFeatureUsage(featureKey);
  const nextDaily = currentDaily + 1;

  const currentMonthly = getLocalMonthlyUsage(featureKey);
  const nextMonthly = currentMonthly + 1;

  inMemoryUsage[dailyKey] = nextDaily;
  inMemoryUsage[monthlyKey] = nextMonthly;

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(dailyKey, String(nextDaily));
      localStorage.setItem(monthlyKey, String(nextMonthly));
    } catch {}
  }

  // Also sync to cloud if authenticated
  if (isSupabaseConfigured() && userId) {
    try {
      Promise.resolve(supabase.rpc("increment_feature_usage", { p_feature_key: featureKey })).catch(() => {});
    } catch {}
  }

  return nextDaily;
}

export interface AccessCheckResult {
  allowed: boolean;
  reason?:
    | "premium"
    | "free_unlimited"
    | "daily_limit_available"
    | "daily_limit_exceeded"
    | "monthly_limit_exceeded"
    | "locked_premium_only"
    | "disabled"
    | "active_session_protected";
  freeDailyLimit?: number | null;
  dailyLimit?: number | null;
  monthlyLimit?: number | null;
  usedToday?: number;
  remainingToday?: number;
  message?: string;
  rule?: FeatureAccessRule;
}

export interface AccessCheckOptions {
  isInActiveSession?: boolean;
}

/** Central synchronous access evaluation with non-disruptive active test protection */
export function canAccess(
  featureKey: string,
  userProfile?: UserProfile | null,
  options?: AccessCheckOptions
): AccessCheckResult {
  // CRITICAL INTEGRITY RULE: Active test attempts must NEVER be interrupted or locked mid-flight!
  if (options?.isInActiveSession) {
    return {
      allowed: true,
      reason: "active_session_protected",
    };
  }

  const profile = userProfile || loadUserProfile();
  const isPremiumActive = Boolean(
    profile?.isPremium &&
      (!profile?.premiumUntil || new Date(profile.premiumUntil).getTime() > Date.now())
  );

  // 1. Premium users are ALWAYS allowed full access unless feature is disabled globally
  const rules = getLocalFeatureRules();
  const rule = rules[featureKey] || DEFAULT_FEATURE_RULES[featureKey];

  // If rule does not exist, default allow
  if (!rule) {
    return { allowed: true, reason: "free_unlimited" };
  }

  // If feature is disabled globally by Admin
  if (!rule.is_enabled || rule.access_level === "disabled") {
    return {
      allowed: false,
      reason: "disabled",
      message: "यह सुविधा वर्तमान में व्यवस्थापक द्वारा अस्थायी रूप से बंद है।",
      rule,
    };
  }

  if (isPremiumActive) {
    return { allowed: true, reason: "premium", rule };
  }

  // 2. Free / Non-Premium User Evaluation
  // If feature is configured as FREE or BOTH
  const effectiveDailyLimit =
    rule.daily_limit !== undefined ? rule.daily_limit : rule.free_daily_limit;
  const effectiveMonthlyLimit = rule.monthly_limit;

  if (rule.access_level === "free") {
    return { allowed: true, reason: "free_unlimited", rule };
  }

  // Feature is PREMIUM ONLY:
  if (rule.access_level === "premium") {
    if (effectiveDailyLimit === 0 || effectiveDailyLimit === null) {
      return {
        allowed: false,
        reason: "locked_premium_only",
        freeDailyLimit: 0,
        dailyLimit: 0,
        usedToday: 0,
        remainingToday: 0,
        message:
          rule.custom_lock_message ||
          "यह सुविधा VIP सदस्यों के लिए आरक्षित है। अनलॉक करने हेतु VIP पास में अपग्रेड करें।",
        rule,
      };
    }
  }

  // Feature is 'both' or has a positive daily limit:
  if (effectiveDailyLimit !== null && effectiveDailyLimit !== undefined) {
    if (effectiveDailyLimit === 0) {
      return {
        allowed: false,
        reason: "locked_premium_only",
        freeDailyLimit: 0,
        dailyLimit: 0,
        usedToday: 0,
        remainingToday: 0,
        message: rule.custom_lock_message || "यह सुविधा VIP पास में शामिल है।",
        rule,
      };
    }

    const usedToday = getLocalFeatureUsage(featureKey);
    if (usedToday >= effectiveDailyLimit) {
      return {
        allowed: false,
        reason: "daily_limit_exceeded",
        freeDailyLimit: effectiveDailyLimit,
        dailyLimit: effectiveDailyLimit,
        usedToday,
        remainingToday: 0,
        message:
          rule.custom_lock_message ||
          `दैनिक मुफ़्त सीमा (${effectiveDailyLimit}) पूर्ण हो चुकी है। असीमित उपयोग के लिए VIP पास लें।`,
        rule,
      };
    }

    // Check monthly limit if configured
    if (effectiveMonthlyLimit !== null && effectiveMonthlyLimit !== undefined && effectiveMonthlyLimit > 0) {
      const usedMonth = getLocalMonthlyUsage(featureKey);
      if (usedMonth >= effectiveMonthlyLimit) {
        return {
          allowed: false,
          reason: "monthly_limit_exceeded",
          freeDailyLimit: effectiveDailyLimit,
          dailyLimit: effectiveDailyLimit,
          monthlyLimit: effectiveMonthlyLimit,
          usedToday,
          remainingToday: 0,
          message:
            rule.custom_lock_message ||
            `मासिक मुफ़्त सीमा (${effectiveMonthlyLimit}) पूरी हो चुकी है। असीमित उपयोग हेतु VIP पास लें।`,
          rule,
        };
      }
    }

    // Within limit
    return {
      allowed: true,
      reason: "daily_limit_available",
      freeDailyLimit: effectiveDailyLimit,
      dailyLimit: effectiveDailyLimit,
      monthlyLimit: effectiveMonthlyLimit,
      usedToday,
      remainingToday: effectiveDailyLimit - usedToday,
      rule,
    };
  }

  // Unlimited free access
  return { allowed: true, reason: "free_unlimited", rule };
}

// ----------------------------------------------------------------------------
// Supabase Realtime Listener Setup
// ----------------------------------------------------------------------------
let realtimeChannelSubscribed = false;

export function setupFeatureAccessRealtimeSubscription(): () => void {
  if (typeof window === "undefined" || !isSupabaseConfigured() || realtimeChannelSubscribed) {
    return () => {};
  }

  try {
    const channel = supabase
      .channel("disha_feature_access_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "feature_access" },
        (payload) => {
          fetchFeatureRulesFromCloud().catch(() => {});
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "subscription_plans" },
        () => {
          window.dispatchEvent(new CustomEvent("disha_plans_cloud_sync_needed"));
        }
      )
      .subscribe();

    realtimeChannelSubscribed = true;

    return () => {
      supabase.removeChannel(channel).catch(() => {});
      realtimeChannelSubscribed = false;
    };
  } catch {
    return () => {};
  }
}
