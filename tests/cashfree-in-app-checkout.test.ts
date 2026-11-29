// @vitest-environment jsdom
import { describe, test, expect, beforeEach, vi } from "vitest";
import * as cashfreeService from "../src/services/payment/cashfreeService";
import { Capacitor } from "@capacitor/core";
import { CFPaymentGateway } from "capacitor-plugin-cashfree-pg";

// Mock canvas-confetti
vi.mock("canvas-confetti", () => ({
  default: vi.fn(),
}));

// Mock native Cashfree Capacitor plugin
vi.mock("capacitor-plugin-cashfree-pg", () => ({
  CFPaymentGateway: {
    doWebCheckoutPayment: vi.fn().mockResolvedValue({ orderID: "DPYQ_TEST_123" }),
    doSubscriptionPayment: vi.fn().mockResolvedValue({ orderID: "DPYQ_AUTOPAY_123" }),
    doUPIPayment: vi.fn().mockResolvedValue({ orderID: "DPYQ_TEST_123" }),
  },
}));

// Mock Supabase
vi.mock("../src/lib/supabase", () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (funcName: string) => {
        if (funcName === "create-cashfree-order") {
          return {
            data: {
              success: true,
              orderId: "DPYQ_TEST_123",
              paymentSessionId: "session_test_456",
              environment: "PRODUCTION",
              isAutoPay: false,
            },
            error: null,
          };
        }
        if (funcName === "verify-cashfree-order") {
          return {
            data: {
              success: true,
              isPremium: true,
              planId: "monthly",
            },
            error: null,
          };
        }
        return { data: {}, error: null };
      }),
    },
  },
}));

describe("In-App Cashfree Checkout Flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("initiateCashfreePayment launches native Cashfree Android plugin on native platform", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);

    const statusUpdates: string[] = [];
    const res = await cashfreeService.initiateCashfreePayment(
      "monthly",
      { id: "user_123", email: "test@example.com", name: "Student" },
      (status) => {
        statusUpdates.push(status);
      }
    );

    expect(res.success).toBe(true);
    expect(res.orderId).toBe("DPYQ_TEST_123");
    expect(CFPaymentGateway.doWebCheckoutPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        session: expect.objectContaining({
          payment_session_id: "session_test_456",
          orderID: "DPYQ_TEST_123",
          environment: "PRODUCTION",
        }),
      })
    );
  });

  test("initiateCashfreePayment launches native doSubscriptionPayment for AutoPay on native platform", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);

    // Mock create-cashfree-order returning an AutoPay plan
    const { supabase } = await import("../src/lib/supabase");
    (supabase.functions.invoke as any).mockImplementationOnce(async () => ({
      data: {
        success: true,
        orderId: "DPYQ_AUTOPAY_123",
        subscriptionId: "sub_123",
        subscriptionSessionId: "sub_sess_789",
        environment: "PRODUCTION",
        isAutoPay: true,
      },
      error: null,
    }));

    const res = await cashfreeService.initiateCashfreePayment(
      "trial_weekly",
      { id: "user_123", email: "test@example.com", name: "Student" }
    );

    expect(res.success).toBe(true);
    expect(res.orderId).toBe("DPYQ_AUTOPAY_123");
    expect(CFPaymentGateway.doSubscriptionPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        session: expect.objectContaining({
          subscription_id: "sub_123",
          subscription_session_id: "sub_sess_789",
          environment: "PRODUCTION",
        }),
      })
    );
  });

  test("prewarmCashfreeSdk pre-fetches SDK script without throwing error", () => {
    expect(() => {
      cashfreeService.prewarmCashfreeSdk("production");
    }).not.toThrow();
  });

  test("verifyCashfreeOrder triggers celebration and dispatches event upon success", async () => {
    const dispatchSpy = vi.spyOn(window, "dispatchEvent");
    const res = await cashfreeService.verifyCashfreeOrder("DPYQ_TEST_123");

    expect(res.success).toBe(true);
    expect(res.isPremium).toBe(true);
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "disha_subscription_updated",
      })
    );
  });

  test("pending order recovery clears storage key upon successful verification", async () => {
    cashfreeService.savePendingOrder("DPYQ_PENDING_ORDER_001");
    expect(cashfreeService.getPendingOrder()).toBe("DPYQ_PENDING_ORDER_001");

    const rec = await cashfreeService.recoverPendingOrder();
    expect(rec.success).toBe(true);
    expect(cashfreeService.getPendingOrder()).toBeNull();
  });
});
