import { describe, it, expect } from "vitest";
import {
  DEFAULT_PREMIUM_PLANS,
  formatPlanSubtitle,
  getRecommendedPlan,
  AdminPremiumPlan,
} from "../src/services/payment/premiumConfigService";

describe("Premium Plans Configuration & Helpers", () => {
  it("enforces strict price integrity for standard plans", () => {
    const trial = DEFAULT_PREMIUM_PLANS.find((p) => p.id === "trial_weekly");
    const monthly = DEFAULT_PREMIUM_PLANS.find((p) => p.id === "monthly");
    const yearly = DEFAULT_PREMIUM_PLANS.find((p) => p.id === "yearly");

    expect(trial?.amount).toBe(1);
    expect(monthly?.amount).toBe(10);
    expect(yearly?.amount).toBe(149);
  });

  it("formatPlanSubtitle returns clear pricing and duration subtitle", () => {
    const trial = DEFAULT_PREMIUM_PLANS.find((p) => p.id === "trial_weekly")!;
    const monthly = DEFAULT_PREMIUM_PLANS.find((p) => p.id === "monthly")!;
    const yearly = DEFAULT_PREMIUM_PLANS.find((p) => p.id === "yearly")!;

    expect(formatPlanSubtitle(trial)).toContain("₹1");
    expect(formatPlanSubtitle(monthly)).toContain("₹10");
    expect(formatPlanSubtitle(yearly)).toContain("₹149");
    expect(formatPlanSubtitle(yearly)).toContain("₹12");
  });

  it("getRecommendedPlan prefers yearly plan or plan tagged as popular", () => {
    const rec = getRecommendedPlan(DEFAULT_PREMIUM_PLANS);
    expect(rec.id).toBe("yearly");
  });
});
