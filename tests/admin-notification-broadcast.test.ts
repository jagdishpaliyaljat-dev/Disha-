// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock Supabase to ensure pure, isolated, deterministic unit tests
const mockCloudRows: any[] = [];
vi.mock("../src/lib/supabase", () => {
  return {
    isSupabaseConfigured: () => true,
    supabase: {
      from: (table: string) => ({
        insert: async (row: any) => {
          mockCloudRows.push({ ...row });
          return { error: null };
        },
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({
                data: mockCloudRows.filter((r) => r.is_active !== false),
                error: null,
              }),
            }),
          }),
        }),
        update: (updates: any) => ({
          eq: async (_col: string, val: string) => {
            const idx = mockCloudRows.findIndex((r) => r.id === val);
            if (idx !== -1) {
              mockCloudRows[idx] = { ...mockCloudRows[idx], ...updates };
            }
            return { error: null };
          },
        }),
      }),
    },
  };
});

import {
  sendBroadcastNotification,
  fetchActiveBroadcasts,
  deleteBroadcastNotification,
  mergeBroadcastsIntoUserNotifications,
  normalizeAndValidateHttpUrl,
  BroadcastNotification
} from "../src/utils/broadcastNotificationService";

describe("Broadcast Notification Service Enhancements", () => {
  beforeEach(() => {
    localStorage.clear();
    mockCloudRows.length = 0;
  });

  it("sanitizes broadcast input and falls back English to Hindi when English is empty", async () => {
    const res = await sendBroadcastNotification({
      hindiTitle: "🔴 नया महा-मॉक टेस्ट लाइव है",
      title: "",
      hindiMessage: "अभी अभ्यास करें और अपनी रैंक देखें।",
      message: "",
      category: "test",
      priority: "high",
      targetExam: "all",
      actionType: "open_tab",
      sentBy: "Disha Admin",
    });

    expect(res.success).toBe(true);
    const active = await fetchActiveBroadcasts();
    expect(active.length).toBeGreaterThan(0);
    const created = active[0];
    expect(created.hindiTitle).toBe("🔴 नया महा-मॉक टेस्ट लाइव है");
    expect(created.title).toBe("🔴 नया महा-मॉक टेस्ट लाइव है");
    expect(created.hindiMessage).toBe("अभी अभ्यास करें और अपनी रैंक देखें।");
    expect(created.message).toBe("अभी अभ्यास करें और अपनी रैंक देखें।");
    expect(created.actionPayload).toEqual({ tab: "live_tests" });
  });

  describe("URL Normalization & XSS Security", () => {
    it("auto-prepends https:// when missing and validates valid domains", () => {
      const res = normalizeAndValidateHttpUrl("rpsc.rajasthan.gov.in/news");
      expect(res.valid).toBe(true);
      expect(res.normalized).toBe("https://rpsc.rajasthan.gov.in/news");
    });

    it("rejects malicious XSS schemes like javascript: and data:", () => {
      const jsUrl = normalizeAndValidateHttpUrl("javascript:alert(1)");
      expect(jsUrl.valid).toBe(false);

      const dataUrl = normalizeAndValidateHttpUrl("data:text/html,<script>alert(1)</script>");
      expect(dataUrl.valid).toBe(false);
    });

    it("rejects empty or whitespace-only URLs", () => {
      const empty = normalizeAndValidateHttpUrl("   ");
      expect(empty.valid).toBe(false);
    });
  });

  it("normalizes external URL when actionType is open_link", async () => {
    const res = await sendBroadcastNotification({
      hindiTitle: "📢 RPSC प्रेस नोट",
      title: "RPSC Press Note",
      hindiMessage: "आधिकारिक वेबसाइट पर चेक करें।",
      message: "Check official website.",
      category: "exam",
      priority: "urgent",
      targetExam: "RAS",
      actionType: "open_link",
      actionUrl: "rpsc.rajasthan.gov.in/news",
      sentBy: "Disha Admin",
    });

    expect(res.success).toBe(true);
    const active = await fetchActiveBroadcasts();
    const created = active.find((b) => b.id === res.id);
    expect(created?.actionUrl).toBe("https://rpsc.rajasthan.gov.in/news");
  });

  it("correctly merges broadcasts with target exam filtering and deep links", () => {
    const broadcasts: BroadcastNotification[] = [
      {
        id: "b1",
        title: "RAS Alert",
        hindiTitle: "RAS सूचना",
        message: "RAS notification body",
        hindiMessage: "RAS संदेश",
        category: "exam",
        priority: "urgent",
        targetExam: "RAS",
        actionType: "open_practice",
        createdAt: new Date().toISOString(),
        isActive: true,
      },
      {
        id: "b2",
        title: "General Alert",
        hindiTitle: "सामान्य सूचना",
        message: "General notification body",
        hindiMessage: "सामान्य संदेश",
        category: "general",
        priority: "normal",
        targetExam: "all",
        actionType: "open_tab",
        createdAt: new Date().toISOString(),
        isActive: true,
      },
    ];

    const rasResult = mergeBroadcastsIntoUserNotifications([], broadcasts, "RAS");
    expect(rasResult.updatedNotifications.length).toBe(2);
    // b1 is open_practice -> actionData should be { tab: "topics" }
    expect(rasResult.updatedNotifications[0].actionType).toBe("open_practice");
    expect(rasResult.updatedNotifications[0].actionData).toEqual({ tab: "topics" });

    const reetResult = mergeBroadcastsIntoUserNotifications([], broadcasts, "REET");
    expect(reetResult.updatedNotifications.length).toBe(1);
    expect(reetResult.updatedNotifications[0].id).toBe("b2");
    expect(reetResult.updatedNotifications[0].actionData).toEqual({ tab: "live_tests" });
  });

  it("deletes broadcast from local storage cache properly", async () => {
    const res = await sendBroadcastNotification({
      hindiTitle: "टेस्ट डिलीट",
      title: "Test Delete",
      hindiMessage: "यह डिलीट होगा",
      message: "This will be deleted",
      category: "general",
      priority: "normal",
      targetExam: "all",
      actionType: "none",
    });

    expect(res.success).toBe(true);
    const beforeList = await fetchActiveBroadcasts();
    expect(beforeList.some((b) => b.id === res.id)).toBe(true);

    const delSuccess = await deleteBroadcastNotification(res.id);
    expect(delSuccess).toBe(true);

    const afterList = await fetchActiveBroadcasts();
    expect(afterList.some((b) => b.id === res.id)).toBe(false);
  });
});
