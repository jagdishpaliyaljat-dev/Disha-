// @vitest-environment jsdom
import React, { act } from "react";
import ReactDOM from "react-dom/client";
import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import { PremiumUpgradeModal } from "../src/components/payment/PremiumUpgradeModal";
import * as cashfreeService from "../src/services/payment/cashfreeService";
import * as upiPaymentService from "../src/services/payment/upiPaymentService";
import * as premiumConfigService from "../src/services/payment/premiumConfigService";
import { UserProfile } from "../src/types";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// Mock audio/haptic feedback
vi.mock("../src/utils/audioFeedback", () => ({
  triggerHaptic: vi.fn(),
  playClickSound: vi.fn(),
}));

// Mock Supabase
vi.mock("../src/lib/supabase", () => {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    neq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({ data: null, error: null }),
    then: (resolve: any) => resolve({ data: [], error: null }),
  };
  return {
    isSupabaseConfigured: () => true,
    supabase: {
      from: () => chain,
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
      },
    },
  };
});

describe("Premium Plans & Payment Gateway — User Experience E2E", () => {
  let container: HTMLDivElement | null = null;
  let root: ReactDOM.Root | null = null;

  const mockUser: UserProfile = {
    id: "user_test_student_101",
    name: "Aman Verma",
    email: "aman.verma@example.com",
    avatar: "avatar_1",
    examCategory: "RAS",
    streak: 5,
    xp: 320,
    coins: 50,
    isPremium: false,
    created_at: new Date().toISOString(),
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = ReactDOM.createRoot(container);
    vi.clearAllMocks();

    // Mock clipboard API
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  afterEach(() => {
    if (root && container) {
      act(() => {
        root?.unmount();
      });
      container.remove();
      container = null;
      root = null;
    }
  });

  test("User Experience 1: Student opens modal and views 3 plans, pricing & benefits", async () => {
    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={mockUser}
        />
      );
    });

    const text = container?.textContent || "";

    // 1. Header & Title
    expect(text).toContain("Pricing");
    expect(text).toContain("Get unlimited");
    expect(text).toContain("access to all features");

    // 2. Plans & Prices (Monthly ₹10, Yearly ₹149, Lifetime ₹249)
    expect(text).toContain("Monthly");
    expect(text).toContain("₹10");
    expect(text).toContain("Yearly");
    expect(text).toContain("₹149");
    expect(text).toContain("Lifetime Pass");
    expect(text).toContain("₹249");

    // 3. Highlight Badge
    expect(text).toContain("BEST VALUE");

    // 4. Student Benefits
    expect(text).toContain("What's included");
    expect(text).toContain("20,000+ Previous Year Questions");
    expect(text).toContain("100% Ad-Free uninterrupted study experience");
    expect(text).toContain("Disha AI Tutor 24×7 instant doubt resolution");
    expect(text).toContain("Live 1v1 Battle, Mock Tests & State Merit Rank");
    expect(text).toContain("Unlimited PDF question papers export");

    // 5. Main Action CTA
    expect(text).toContain("Get Full Access");

    // 6. Footer Links
    expect(text).toContain("Terms of Use");
    expect(text).toContain("Privacy Policy");
    expect(text).toContain("Restore");
  });

  test("User Experience 2: Student selects different subscription plans", async () => {
    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={mockUser}
        />
      );
    });

    const planButtons = container?.querySelectorAll("button[type='button']");
    expect(planButtons?.length).toBeGreaterThanOrEqual(3);

    // Click Monthly plan button
    const monthlyBtn = Array.from(planButtons || []).find((b) =>
      b.textContent?.includes("Monthly")
    );
    expect(monthlyBtn).toBeDefined();

    await act(async () => {
      monthlyBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(monthlyBtn?.className).toContain("bg-[#7045D8]/15");

    // Click Lifetime pass button
    const lifetimeBtn = Array.from(planButtons || []).find((b) =>
      b.textContent?.includes("Lifetime Pass")
    );
    expect(lifetimeBtn).toBeDefined();

    await act(async () => {
      lifetimeBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(lifetimeBtn?.className).toContain("bg-[#7045D8]/15");
  });

  test("User Experience 3: Unauthenticated user clicks Get Full Access -> prompts login", async () => {
    const onOpenLoginMock = vi.fn();

    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={null}
          onOpenLogin={onOpenLoginMock}
        />
      );
    });

    const ctaBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Get Full Access")
    );
    expect(ctaBtn).toBeDefined();

    await act(async () => {
      ctaBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(onOpenLoginMock).toHaveBeenCalledTimes(1);
  });

  test("User Experience 4: Logged-in student clicks Get Full Access -> initiates Cashfree payment", async () => {
    const initiateSpy = vi
      .spyOn(cashfreeService, "initiateCashfreePayment")
      .mockResolvedValue({
        success: true,
        orderId: "DPYQ_TEST_ORDER_001",
        paymentSessionId: "session_test_token_123",
        environment: "PRODUCTION",
      });

    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={mockUser}
        />
      );
    });

    const ctaBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Get Full Access")
    );
    expect(ctaBtn).toBeDefined();

    await act(async () => {
      ctaBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    // initiateCashfreePayment is called with (planId, userObj, callback)
    expect(initiateSpy).toHaveBeenCalledWith(
      "yearly",
      expect.objectContaining({
        id: "user_test_student_101",
        email: "aman.verma@example.com",
        name: "Aman Verma",
      }),
      expect.any(Function)
    );
  });

  test("User Experience 5: Sideloaded APK fallback resilience in Cashfree checkout", async () => {
    const mockOrderResult = {
      success: false,
      error: "sideload_integrity_fallback",
      orderId: "DPYQ_FALLBACK_ORDER_002",
      paymentSessionId: "sess_sideload_test_abc",
      environment: "PRODUCTION",
    };

    vi.spyOn(cashfreeService, "initiateCashfreePayment").mockResolvedValue(
      mockOrderResult
    );

    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={mockUser}
        />
      );
    });

    const ctaBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Get Full Access")
    );

    await act(async () => {
      ctaBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const text = container?.textContent || "";
    expect(text).not.toContain("Crash");
    expect(text).not.toContain("Fatal");
  });

  test("User Experience 6: Student uses UPI QR flow and submits UTR", async () => {
    vi.spyOn(premiumConfigService, "fetchPaymentGatewayConfigFromCloud").mockResolvedValue({
      provider: "cashfree",
      cashfree: { enabled: true, environment: "PRODUCTION" },
      upi: {
        enabled: true,
        upiId: "dishaexam@okaxis",
        payeeName: "Disha PYQ Education",
        qrImageUrl: "https://example.com/qr.png",
      },
    });

    const submitUtrSpy = vi
      .spyOn(upiPaymentService, "submitStudentUpiPayment")
      .mockResolvedValue({
        success: true,
        orderId: "UPI_ORDER_999",
      });

    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={mockUser}
        />
      );
    });

    // 1. Click "Pay via UPI QR instead"
    const upiToggleBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Pay via UPI QR instead")
    );
    expect(upiToggleBtn).toBeDefined();

    await act(async () => {
      upiToggleBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(container?.textContent).toContain("UPI QR Payment");
    expect(container?.textContent).toContain("dishaexam@okaxis");

    // 2. Set UTR value via prototype setter
    const utrInput = container?.querySelector("input[placeholder*='UTR']") as HTMLInputElement;
    expect(utrInput).toBeDefined();

    await act(async () => {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
      )?.set;
      nativeInputValueSetter?.call(utrInput, "123456789012");
      utrInput.dispatchEvent(new Event("input", { bubbles: true }));
      utrInput.dispatchEvent(new Event("change", { bubbles: true }));
    });

    // 3. Click Submit UTR
    const submitBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Submit UTR")
    );
    expect(submitBtn).toBeDefined();

    await act(async () => {
      submitBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(submitUtrSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user_test_student_101",
        utrNumber: "123456789012",
      })
    );

    expect(container?.textContent).toContain("UTR सबमिट हो गया");
  });

  test("User Experience 7: Student reads Terms of Use and Privacy Policy", async () => {
    await act(async () => {
      root?.render(
        <PremiumUpgradeModal
          isOpen={true}
          onClose={() => {}}
          currentUser={mockUser}
        />
      );
    });

    // 1. Click Terms of Use
    const termsBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Terms of Use")
    );
    expect(termsBtn).toBeDefined();

    await act(async () => {
      termsBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(container?.textContent).toContain("सदस्यता और नवीनीकरण");
    expect(container?.textContent).toContain("रिफंड नीति");

    // Close Terms
    const closeLegalBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent === "Close"
    );
    await act(async () => {
      closeLegalBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    // 2. Click Privacy Policy
    const privacyBtn = Array.from(container?.querySelectorAll("button") || []).find(
      (b) => b.textContent?.includes("Privacy Policy")
    );
    expect(privacyBtn).toBeDefined();

    await act(async () => {
      privacyBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(container?.textContent).toContain("डेटा गोपनीयता");
    expect(container?.textContent).toContain("भुगतान सुरक्षा");
  });
});
