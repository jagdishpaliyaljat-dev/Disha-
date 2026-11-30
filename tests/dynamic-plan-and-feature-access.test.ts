import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  DEFAULT_PLANS,
  DEFAULT_FREE_PLAN_CONFIG,
  DEFAULT_FEATURE_MATRIX,
  getLocalSubscriptionPlans,
  saveSubscriptionPlan,
  duplicateSubscriptionPlan,
  archiveSubscriptionPlan,
  togglePlanStatus,
  reorderPlans,
  fetchFreePlanConfig,
  saveFreePlanConfig,
  getLocalFeatureMatrix,
  saveFeatureMatrixRule,
  saveAllFeatureMatrix,
} from "../src/services/payment/planManagementService";
import {
  canAccess,
  trackFeatureUsage,
  getLocalFeatureUsage,
  DEFAULT_FEATURE_RULES,
} from "../src/services/payment/featureAccessService";
import { UserProfile } from "../src/types";

describe("DISHA PYQ – Dynamic Plan & Feature Access Control System", () => {
  beforeEach(() => {
    // Clear localStorage simulation
    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // 1. PLAN MANAGEMENT
  // ==========================================================================
  describe("1. Plan Management CRUD & Authoritative Pricing", () => {
    it("should provide all built-in plans with correct pricing and durations", () => {
      const plans = getLocalSubscriptionPlans();
      expect(plans.length).toBeGreaterThanOrEqual(7);

      const free = plans.find((p) => p.id === "free");
      expect(free).toBeDefined();
      expect(free?.amount).toBe(0);
      expect(free?.type).toBe("free");

      const trial = plans.find((p) => p.id === "trial_weekly");
      expect(trial?.amount).toBe(1);
      expect(trial?.durationDays).toBe(7);
      expect(trial?.isAutoPay).toBe(true);

      const monthly = plans.find((p) => p.id === "monthly");
      expect(monthly?.amount).toBe(10);
      expect(monthly?.durationDays).toBe(30);

      const quarterly = plans.find((p) => p.id === "quarterly");
      expect(quarterly?.amount).toBe(29);
      expect(quarterly?.durationDays).toBe(90);

      const halfYearly = plans.find((p) => p.id === "half_yearly");
      expect(halfYearly?.amount).toBe(59);
      expect(halfYearly?.durationDays).toBe(180);

      const yearly = plans.find((p) => p.id === "yearly");
      expect(yearly?.amount).toBe(149);
      expect(yearly?.durationDays).toBe(365);
      expect(yearly?.isPopular).toBe(true);

      const lifetime = plans.find((p) => p.id === "lifetime");
      expect(lifetime?.amount).toBe(249);
      expect(lifetime?.durationType).toBe("lifetime");
    });

    it("should allow creating, editing, and activating a custom plan", async () => {
      const newPlan = {
        id: "cet_exam_booster",
        type: "custom" as const,
        name: "CET Exam Booster 45-Day Pass",
        hindiName: "CET स्पेशल 45-दिन पास",
        amount: 39,
        originalAmount: 79,
        durationDays: 45,
        durationType: "days" as const,
        tag: "🎯 CET स्पेशल",
        benefits: ["सभी CET टेस्ट सीरीज अनलॉक", "AI ट्यूटर असीमित"],
        featurePermissions: {},
        isPopular: false,
        isAutoPay: false,
        isActive: true,
        isArchived: false,
        displayOrder: 10,
      };

      const res = await saveSubscriptionPlan(newPlan, "admin@disha.com");
      expect(res.success).toBe(true);

      const currentPlans = getLocalSubscriptionPlans();
      const saved = currentPlans.find((p) => p.id === "cet_exam_booster");
      expect(saved).toBeDefined();
      expect(saved?.amount).toBe(39);
      expect(saved?.hindiName).toBe("CET स्पेशल 45-दिन पास");
    });

    it("should duplicate an existing plan with an independent ID", async () => {
      const dupRes = await duplicateSubscriptionPlan("monthly", "admin@disha.com");
      expect(dupRes.success).toBe(true);
      expect(dupRes.newPlanId).toContain("monthly_copy");

      const currentPlans = getLocalSubscriptionPlans();
      const copy = currentPlans.find((p) => p.id === dupRes.newPlanId);
      expect(copy).toBeDefined();
      expect(copy?.amount).toBe(10);
      expect(copy?.durationDays).toBe(30);
    });

    it("should archive a plan and prevent archiving the Free Plan", async () => {
      const freeAttempt = await archiveSubscriptionPlan("free", "admin@disha.com");
      expect(freeAttempt.success).toBe(false);
      expect(freeAttempt.error).toContain("Free Plan");

      const monthlyArchive = await archiveSubscriptionPlan("quarterly", "admin@disha.com");
      expect(monthlyArchive.success).toBe(true);

      const plans = getLocalSubscriptionPlans();
      const archived = plans.find((p) => p.id === "quarterly");
      expect(archived?.isArchived).toBe(true);
      expect(archived?.isActive).toBe(false);
    });

    it("should toggle plan active status", async () => {
      await togglePlanStatus("monthly", false, "admin@disha.com");
      let plans = getLocalSubscriptionPlans();
      expect(plans.find((p) => p.id === "monthly")?.isActive).toBe(false);

      await togglePlanStatus("monthly", true, "admin@disha.com");
      plans = getLocalSubscriptionPlans();
      expect(plans.find((p) => p.id === "monthly")?.isActive).toBe(true);
    });

    it("should reorder plans and persist order sequence", async () => {
      const newOrder = ["yearly", "lifetime", "monthly", "free"];
      const res = await reorderPlans(newOrder, "admin@disha.com");
      expect(res.success).toBe(true);

      const plans = getLocalSubscriptionPlans();
      const yearly = plans.find((p) => p.id === "yearly");
      const lifetime = plans.find((p) => p.id === "lifetime");
      expect(yearly?.displayOrder).toBe(0);
      expect(lifetime?.displayOrder).toBe(1);
    });
  });

  // ==========================================================================
  // 2. FREE PLAN CONTROL
  // ==========================================================================
  describe("2. Dedicated Free Plan Configuration", () => {
    it("should load default Free Plan config with valid question, test and bookmark limits", () => {
      const freeConfig = DEFAULT_FREE_PLAN_CONFIG;
      expect(freeConfig.id).toBe("free");
      expect(freeConfig.questionLimitDaily).toBe(30);
      expect(freeConfig.questionLimitMonthly).toBe(600);
      expect(freeConfig.mockTestLimitDaily).toBe(1);
      expect(freeConfig.bookmarksMax).toBe(50);
      expect(freeConfig.testHistoryRetentionDays).toBe(14);
      expect(freeConfig.accessibleFeatures).toContain("pyq_practice");
      expect(freeConfig.accessibleFeatures).toContain("mock_tests");
    });

    it("should save custom Free Plan limits and support unlimited toggles", async () => {
      const customConfig = {
        questionLimitDaily: null, // unlimited daily questions
        mockTestLimitDaily: 2,
        bookmarksMax: 100,
        testHistoryRetentionDays: null, // lifetime retention
      };

      const res = await saveFreePlanConfig(customConfig, "admin@disha.com");
      expect(res.success).toBe(true);

      const updated = await fetchFreePlanConfig();
      expect(updated.questionLimitDaily).toBeNull();
      expect(updated.mockTestLimitDaily).toBe(2);
      expect(updated.bookmarksMax).toBe(100);
      expect(updated.testHistoryRetentionDays).toBeNull();
    });
  });

  // ==========================================================================
  // 3. DYNAMIC FEATURE PERMISSION MATRIX & ACCESS ENFORCEMENT
  // ==========================================================================
  describe("3. Dynamic Feature Permission Matrix & Runtime Enforcement", () => {
    const freeStudent: UserProfile = {
      id: "student_free_01",
      email: "free@student.in",
      displayName: "मुफ़्त छात्र",
      isPremium: false,
    };

    const premiumStudent: UserProfile = {
      id: "student_vip_01",
      email: "vip@student.in",
      displayName: "VIP छात्र",
      isPremium: true,
      premiumPlan: "yearly",
      premiumUntil: new Date(Date.now() + 300 * 86400000).toISOString(),
    };

    const expiredStudent: UserProfile = {
      id: "student_expired_01",
      email: "expired@student.in",
      displayName: "एक्सपायर्ड छात्र",
      isPremium: true,
      premiumPlan: "monthly",
      premiumUntil: new Date(Date.now() - 5 * 86400000).toISOString(), // 5 days ago
    };

    it("should grant unrestricted access across features to active Premium students", () => {
      const mockTestAccess = canAccess("mock_tests", premiumStudent);
      expect(mockTestAccess.allowed).toBe(true);
      expect(mockTestAccess.reason).toBe("premium");

      const pyqAccess = canAccess("pyq_practice", premiumStudent);
      expect(pyqAccess.allowed).toBe(true);

      const aiAccess = canAccess("ai_tutor", premiumStudent);
      expect(aiAccess.allowed).toBe(true);

      const meritAccess = canAccess("state_merit_rank", premiumStudent);
      expect(meritAccess.allowed).toBe(true);
    });

    it("should block Premium-only features for Free students with custom lock message", () => {
      const meritAccess = canAccess("state_merit_rank", freeStudent);
      expect(meritAccess.allowed).toBe(false);
      expect(meritAccess.reason).toBe("locked_premium_only");
      expect(meritAccess.message).toContain("VIP");

      const pdfAccess = canAccess("pdf_export", freeStudent);
      expect(pdfAccess.allowed).toBe(false);
      expect(pdfAccess.reason).toBe("locked_premium_only");
    });

    it("should treat expired VIP users as Free and enforce Free plan limits", () => {
      const meritAccess = canAccess("state_merit_rank", expiredStudent);
      expect(meritAccess.allowed).toBe(false);
      expect(meritAccess.reason).toBe("locked_premium_only");
    });

    it("should allow Free students within daily limit and block when daily limit is exhausted", async () => {
      const rule = {
        featureKey: "test_quiz_cap",
        category: "tests" as const,
        titleHi: "क्विज़ कैप टेस्ट",
        titleEn: "Quiz Cap Test",
        accessLevel: "both" as const,
        dailyLimit: 2,
        monthlyLimit: 20,
        upgradeRequired: true,
        customLockMessage: "दैनिक सीमा 2 पूर्ण हो चुकी है।",
        isEnabled: true,
        sortOrder: 99,
      };
      await saveFeatureMatrixRule(rule, "admin@disha.com");

      // Attempt 1: 0 used out of 2 -> Allowed
      let check = canAccess("test_quiz_cap", freeStudent);
      expect(check.allowed).toBe(true);
      expect(check.remainingToday).toBe(2);

      // Track 1 usage
      await trackFeatureUsage("test_quiz_cap", freeStudent.id);
      check = canAccess("test_quiz_cap", freeStudent);
      expect(check.allowed).toBe(true);
      expect(check.remainingToday).toBe(1);

      // Track 2nd usage -> reaches limit of 2
      await trackFeatureUsage("test_quiz_cap", freeStudent.id);
      check = canAccess("test_quiz_cap", freeStudent);
      expect(check.allowed).toBe(false);
      expect(check.reason).toBe("daily_limit_exceeded");
      expect(check.remainingToday).toBe(0);
      expect(check.message).toContain("दैनिक सीमा 2");
    });

    it("should immediately deny access if a feature is disabled globally by admin", async () => {
      const rule = {
        featureKey: "pyq_solutions",
        category: "practice" as const,
        titleHi: "विस्तृत प्रश्न हल",
        titleEn: "Detailed Solutions",
        accessLevel: "disabled" as const,
        dailyLimit: 0,
        monthlyLimit: 0,
        upgradeRequired: true,
        customLockMessage: "सुविधा बंद है",
        isEnabled: false,
        sortOrder: 3,
      };
      await saveFeatureMatrixRule(rule, "admin@disha.com");

      const freeCheck = canAccess("pyq_solutions", freeStudent);
      expect(freeCheck.allowed).toBe(false);
      expect(freeCheck.reason).toBe("disabled");

      const vipCheck = canAccess("pyq_solutions", premiumStudent);
      expect(vipCheck.allowed).toBe(false);
      expect(vipCheck.reason).toBe("disabled");
    });
  });

  // ==========================================================================
  // 4. NON-DISRUPTIVE ACTIVE TEST ATTEMPT PROTECTION
  // ==========================================================================
  describe("4. Non-Disruptive Active Test Attempt Protection", () => {
    it("should NEVER interrupt an in-flight test attempt if settings change mid-test", async () => {
      const freeStudent: UserProfile = {
        id: "student_mid_test",
        email: "test@student.in",
        isPremium: false,
      };

      // Even for a feature that is locked or exceeded limit:
      const check = canAccess("mock_tests", freeStudent, {
        isInActiveSession: true,
      });

      expect(check.allowed).toBe(true);
      expect(check.reason).toBe("active_session_protected");
    });
  });

  // ==========================================================================
  // 5. ALL 21 DISHA PYQ FEATURES INTEGRATION
  // ==========================================================================
  describe("5. Complete Coverage of all 21 DISHA PYQ Features", () => {
    const EXPECTED_FEATURES = [
      "pyq_practice",
      "mcq_practice",
      "pyq_solutions",
      "topic_tests",
      "chapter_tests",
      "subject_tests",
      "mock_tests",
      "full_length_tests",
      "custom_test",
      "mistake_bank",
      "bookmarks",
      "revision_tracker",
      "test_history",
      "performance_analytics",
      "state_merit_rank",
      "leaderboard",
      "ai_tutor",
      "live_battle",
      "pdf_export",
      "omr_scanner",
      "ad_free",
    ];

    it("should define and validate all 21 features in the Feature Matrix", () => {
      const matrix = getLocalFeatureMatrix();
      for (const featKey of EXPECTED_FEATURES) {
        const found = matrix.find((f) => f.featureKey === featKey);
        expect(found, `Missing feature: ${featKey}`).toBeDefined();
        expect(found?.titleHi).toBeTruthy();
        expect(found?.titleEn).toBeTruthy();
        expect(found?.category).toBeTruthy();
        expect(["free", "premium", "both", "disabled"]).toContain(found?.accessLevel);
      }
    });
  });
});
