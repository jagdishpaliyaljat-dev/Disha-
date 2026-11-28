// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  sendBroadcastNotification,
  fetchActiveBroadcasts,
  deleteBroadcastNotification,
  mergeBroadcastsIntoUserNotifications,
  BroadcastNotification
} from "../src/utils/broadcastNotificationService";

describe("Broadcast Notification Service Enhancements", () => {
  beforeEach(() => {
    localStorage.clear();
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

  it("correctly merges broadcasts with target exam filtering", () => {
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
        actionType: "none",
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
        actionType: "none",
        createdAt: new Date().toISOString(),
        isActive: true,
      },
    ];

    const rasResult = mergeBroadcastsIntoUserNotifications([], broadcasts, "RAS");
    expect(rasResult.updatedNotifications.length).toBe(2);

    const reetResult = mergeBroadcastsIntoUserNotifications([], broadcasts, "REET");
    expect(reetResult.updatedNotifications.length).toBe(1);
    expect(reetResult.updatedNotifications[0].id).toBe("b2");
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
