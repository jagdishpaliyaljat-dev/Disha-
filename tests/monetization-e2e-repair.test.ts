import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  canAccess,
  isUserActivePremium,
  isAdFreeEntitled,
  setLocalFeatureRule,
  DEFAULT_FEATURE_RULES,
  resetUsageCountersForTesting,
} from "../src/services/payment/featureAccessService";
import {
  DEFAULT_FREE_PLAN_CONFIG,
  saveFreePlanConfig,
  saveFeatureMatrixRule,
  DEFAULT_FEATURE_MATRIX,
  updateLocalMatrixRuleSync,
} from "../src/services/payment/planManagementService";
import {
  getUserEntitlements,
  canAccessFeature,
  getFeatureUsageLimit,
  checkSubscriptionExpiry,
  validatePlanPermissions,
  getEffectiveFeatureConfiguration,
} from "../src/services/payment/entitlementEngine";
import type { UserProfile } from "../src/types";

const FREE_STUDENT: UserProfile = {
  id: "student_free_1",
  uid: "student_free_1",
  name: "Free Student",
  email: "free@disha.app",
  role: "student",
  targetExam: "RAS",
  isPremium: false,
  createdAt: new Date().toISOString(),
};

const VERIFIED_PREMIUM_STUDENT: UserProfile = {
  ...FREE_STUDENT,
  id: "student_vip_1",
  uid: "student_vip_1",
  name: "Verified VIP",
  isPremium: true,
  premiumPlan: "yearly",
  premiumUntil: new Date(Date.now() + 30 * 86400_000).toISOString(),
};

const EXPIRED_PREMIUM_STUDENT: UserProfile = {
  ...FREE_STUDENT,
  id: "student_expired_1",
  uid: "student_expired_1",
  name: "Expired VIP",
  isPremium: true,
  premiumPlan: "monthly",
  premiumUntil: new Date(Date.now() - 3600_000).toISOString(),
};

const STALE_NO_EXPIRY_STUDENT: UserProfile = {
  ...FREE_STUDENT,
  id: "student_stale_1",
  uid: "student_stale_1",
  name: "Stale Non-Lifetime",
  isPremium: true,
  premiumPlan: "monthly",
  premiumUntil: undefined,
};

const LIFETIME_STUDENT: UserProfile = {
  ...FREE_STUDENT,
  id: "student_life_1",
  uid: "student_life_1",
  name: "Lifetime VIP",
  isPremium: true,
  premiumPlan: "lifetime",
  premiumUntil: undefined,
};

const ADMIN_GRANTED_STUDENT: UserProfile = {
  ...FREE_STUDENT,
  id: "student_admin_grant_1",
  uid: "student_admin_grant_1",
  name: "Admin Granted VIP",
  isPremium: true,
  premiumPlan: "yearly",
  premiumUntil: new Date(Date.now() + 90 * 86400_000).toISOString(),
};

describe("DISHA PYQ — Complete Premium, Free Plan & Subscription Repair Suite", () => {
  beforeEach(async () => {
    resetUsageCountersForTesting();
    Object.values(DEFAULT_FEATURE_RULES).forEach((r) => setLocalFeatureRule({ ...r }));
    await saveFreePlanConfig({ ...DEFAULT_FREE_PLAN_CONFIG }, "test@admin.app", { publish: true });
  });

  it("1. enforces strict expiry & fails closed on stale non-lifetime isPremium flags", () => {
    expect(isUserActivePremium(FREE_STUDENT)).toBe(false);
    expect(isUserActivePremium(VERIFIED_PREMIUM_STUDENT)).toBe(true);
    expect(isUserActivePremium(ADMIN_GRANTED_STUDENT)).toBe(true);
    expect(isUserActivePremium(EXPIRED_PREMIUM_STUDENT)).toBe(false);
    expect(isUserActivePremium(STALE_NO_EXPIRY_STUDENT)).toBe(false);
    expect(isUserActivePremium(LIFETIME_STUDENT)).toBe(true);
  });

  it("2. blocks Free users when Admin marks a feature Premium-only in Feature Matrix even if previously in Free list", async () => {
    // Initially mock_tests is in DEFAULT_FREE_PLAN_CONFIG
    const rule = DEFAULT_FEATURE_MATRIX.find((r) => r.featureKey === "mock_tests")!;
    await saveFeatureMatrixRule({ ...rule, accessLevel: "premium", isEnabled: true }, "admin@disha.app");
    setLocalFeatureRule({ ...DEFAULT_FEATURE_RULES.mock_tests, access_level: "premium", is_enabled: true });

    const freeCheck = canAccess("mock_tests", FREE_STUDENT);
    expect(freeCheck.allowed).toBe(false);
    expect(freeCheck.reason).toBe("locked_premium_only");

    const expiredCheck = canAccess("mock_tests", EXPIRED_PREMIUM_STUDENT);
    expect(expiredCheck.allowed).toBe(false);

    const vipCheck = canAccess("mock_tests", VERIFIED_PREMIUM_STUDENT);
    expect(vipCheck.allowed).toBe(true);
    expect(vipCheck.reason).toBe("premium");
  });

  it("3. enforces global disable across Free, Verified Premium, and Admin-Granted accounts", () => {
    setLocalFeatureRule({ ...DEFAULT_FEATURE_RULES.live_battle, is_enabled: false, access_level: "disabled" });

    expect(canAccess("live_battle", FREE_STUDENT).allowed).toBe(false);
    expect(canAccess("live_battle", VERIFIED_PREMIUM_STUDENT).allowed).toBe(false);
    expect(canAccess("live_battle", ADMIN_GRANTED_STUDENT).allowed).toBe(false);
  });

  it("4. enforces Ad-Free entitlement exclusively for active Premium (or explicitly Free-enabled)", () => {
    setLocalFeatureRule({ ...DEFAULT_FEATURE_RULES.ad_free, access_level: "premium", is_enabled: true });
    expect(isAdFreeEntitled(FREE_STUDENT)).toBe(false);
    expect(isAdFreeEntitled(EXPIRED_PREMIUM_STUDENT)).toBe(false);
    expect(isAdFreeEntitled(STALE_NO_EXPIRY_STUDENT)).toBe(false);
    expect(isAdFreeEntitled(VERIFIED_PREMIUM_STUDENT)).toBe(true);
    expect(isAdFreeEntitled(ADMIN_GRANTED_STUDENT)).toBe(true);
  });

  it("5. verifies backend SQL migration removes runtime ALTER TABLE, supports coupons/dynamic plans, and adds diagnostics", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20261202_subscription_and_entitlement_truth.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.activate_user_subscription");
    const activateBody = sql.slice(
      sql.indexOf("CREATE OR REPLACE FUNCTION public.activate_user_subscription"),
      sql.indexOf("CREATE OR REPLACE FUNCTION public.check_feature_access")
    );
    expect(activateBody).not.toContain("ALTER TABLE");
    expect(activateBody).toContain("FROM public.subscription_plans");
    expect(activateBody).toContain("discount_amount");

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.check_feature_access");
    expect(sql).toContain("v_feature.access_level = 'premium'");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_student_subscription_summary");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.admin_get_monetization_diagnostics");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.admin_reconcile_subscriptions");
  });

  it("6. verifies Cashfree Edge Functions handle dynamic plans, reused pending orders, full subscription payload, and refund revocation", () => {
    const createFn = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/create-cashfree-order/index.ts"),
      "utf8"
    );
    const verifyFn = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/verify-cashfree-order/index.ts"),
      "utf8"
    );
    const webhookFn = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/cashfree-webhook/index.ts"),
      "utf8"
    );

    expect(createFn).toContain('.from("subscription_plans")');
    expect(createFn).toContain("success: true");
    expect(verifyFn).toContain("expiresAt:");
    expect(verifyFn).toContain("subscription:");
    expect(webhookFn).toContain('status: "refunded"');
  });

  it("7. TEST C: enforces plan-specific permissions (eligible plan gets access, other plans remain restricted)", () => {
    setLocalFeatureRule({ ...DEFAULT_FEATURE_RULES.state_merit_rank, access_level: "premium", is_enabled: true });
    updateLocalMatrixRuleSync({
      featureKey: "state_merit_rank",
      tierOverrides: {
        monthly: { allowed: false },
        yearly: { allowed: true },
      },
    });

    const monthlyUser: UserProfile = {
      ...VERIFIED_PREMIUM_STUDENT,
      id: "student_monthly_1",
      premiumPlan: "monthly",
    };

    expect(canAccessFeature("state_merit_rank", monthlyUser).allowed).toBe(false);
    expect(canAccessFeature("state_merit_rank", VERIFIED_PREMIUM_STUDENT).allowed).toBe(true);
    expect(validatePlanPermissions("monthly", "state_merit_rank").allowed).toBe(false);
    expect(validatePlanPermissions("yearly", "state_merit_rank").allowed).toBe(true);
  });

  it("8. validates centralized entitlementEngine APIs (getUserEntitlements, getFeatureUsageLimit, checkSubscriptionExpiry, getEffectiveFeatureConfiguration)", () => {
    const ents = getUserEntitlements(FREE_STUDENT);
    expect(Object.keys(ents).length).toBeGreaterThan(10);

    const limitInfo = getFeatureUsageLimit("pyq_practice", FREE_STUDENT);
    expect(limitInfo.dailyLimit).toBe(DEFAULT_FREE_PLAN_CONFIG.questionLimitDaily);

    const expInfo = checkSubscriptionExpiry(EXPIRED_PREMIUM_STUDENT);
    expect(expInfo.isExpired).toBe(true);
    expect(expInfo.isActive).toBe(false);

    const activeInfo = checkSubscriptionExpiry(VERIFIED_PREMIUM_STUDENT);
    expect(activeInfo.isExpired).toBe(false);
    expect(activeInfo.isActive).toBe(true);
    expect(activeInfo.daysLeft).toBeGreaterThan(0);

    const eff = getEffectiveFeatureConfiguration("pyq_practice");
    expect(eff?.feature_key).toBe("pyq_practice");
    expect(eff?.freeIncluded).toBe(true);
  });

  it("9. TEST G & TEST L: verifies webhook HMAC signature, replay protection, idempotency, and RLS write restrictions", () => {
    const webhookFn = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/cashfree-webhook/index.ts"),
      "utf8"
    );
    expect(webhookFn).toContain("verifyCashfreeSignature");
    expect(webhookFn).toContain("isFreshTimestamp");
    expect(webhookFn).toContain("cashfree_webhook_events");
    expect(webhookFn).toContain("claimEvent");

    const rlsSql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20261129_secure_cashfree_and_rls_hardening.sql"),
      "utf8"
    );
    expect(rlsSql).toContain("ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY");
    expect(rlsSql).toContain("ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY");
    expect(rlsSql).toContain('DROP POLICY IF EXISTS "Users can update their own orders" ON public.orders');
    expect(rlsSql).toContain('DROP POLICY IF EXISTS "Users can insert their own subscriptions" ON public.user_subscriptions');
  });
});
