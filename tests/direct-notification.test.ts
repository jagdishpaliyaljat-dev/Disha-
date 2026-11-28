// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

const mockDirectRows: any[] = [];
vi.mock("../src/lib/supabase", () => {
  return {
    isSupabaseConfigured: () => true,
    supabase: {
      auth: {
        getUser: async () => ({
          data: { user: { id: "user_test_123", email: "student@disha.app" } },
          error: null,
        }),
      },
      from: (table: string) => ({
        select: () => ({
          eq: (_col: string, val: string) => ({
            order: () => ({
              limit: async () => ({
                data: mockDirectRows.filter((r) => r.user_id === val),
                error: null,
              }),
            }),
          }),
        }),
        update: (updates: any) => ({
          eq: async (_col: string, val: string) => {
            const idx = mockDirectRows.findIndex((r) => r.id === val);
            if (idx !== -1) {
              mockDirectRows[idx] = { ...mockDirectRows[idx], ...updates };
            }
            return { error: null };
          },
        }),
      }),
      channel: () => ({
        on: () => ({
          subscribe: () => ({}),
        }),
      }),
      removeChannel: () => {},
    },
  };
});

import {
  mapDirectNotificationToAppNotification,
  mergeDirectNotificationsIntoUserNotifications,
  fetchUserDirectNotifications,
  markDirectNotificationAsRead,
  subscribeToUserDirectNotifications
} from "../src/utils/directNotificationService";

describe("Direct Notification Service", () => {
  beforeEach(() => {
    localStorage.clear();
    mockDirectRows.length = 0;
  });

  it("correctly maps a DirectNotificationRecord to AppNotification", () => {
    const raw = {
      id: "notif_101",
      user_id: "user_test_123",
      sent_by: "admin_1",
      title: "Test Direct Title",
      message: "Test Direct Message",
      type: "reward" as const,
      is_read: false,
      read_at: null,
      created_at: new Date().toISOString(),
    };

    const mapped = mapDirectNotificationToAppNotification(raw);
    expect(mapped.id).toBe("direct_notif_101");
    expect(mapped.title).toBe("Test Direct Title");
    expect(mapped.message).toBe("Test Direct Message");
    expect(mapped.priority).toBe("high");
    expect(mapped.read).toBe(false);
  });

  it("fetches direct notifications for a user and returns mapped array", async () => {
    mockDirectRows.push({
      id: "notif_202",
      user_id: "user_test_123",
      sent_by: "admin_1",
      title: "Direct Alert",
      message: "Direct Message body",
      type: "info",
      is_read: false,
      read_at: null,
      created_at: new Date().toISOString(),
    });

    const notifs = await fetchUserDirectNotifications("user_test_123");
    expect(notifs.length).toBe(1);
    expect(notifs[0].id).toBe("direct_notif_202");
    expect(notifs[0].title).toBe("Direct Alert");
  });

  it("merges direct notifications without duplicating existing IDs", () => {
    const existing = [
      {
        id: "direct_notif_202",
        title: "Direct Alert",
        message: "Old",
        timestamp: new Date().toISOString(),
        read: false,
      } as any,
    ];

    const fresh = [
      {
        id: "direct_notif_202",
        title: "Direct Alert",
        message: "Old",
        timestamp: new Date().toISOString(),
        read: false,
      } as any,
      {
        id: "direct_notif_303",
        title: "New Alert",
        message: "New",
        timestamp: new Date().toISOString(),
        read: false,
      } as any,
    ];

    const res = mergeDirectNotificationsIntoUserNotifications(existing, fresh);
    expect(res.updatedNotifications.length).toBe(2);
    expect(res.newCount).toBe(1);
    expect(res.updatedNotifications[0].id).toBe("direct_notif_303");
  });

  it("marks direct notification as read in Supabase and updates local store", async () => {
    mockDirectRows.push({
      id: "notif_404",
      user_id: "user_test_123",
      sent_by: "admin_1",
      title: "Pending Title",
      message: "Pending Msg",
      type: "info",
      is_read: false,
      read_at: null,
      created_at: new Date().toISOString(),
    });

    const ok = await markDirectNotificationAsRead("direct_notif_404");
    expect(ok).toBe(true);
    expect(mockDirectRows[0].is_read).toBe(true);
    expect(mockDirectRows[0].read_at).toBeTruthy();
  });

  it("subscribes and unsubscribes to realtime channel without errors", () => {
    const unsub = subscribeToUserDirectNotifications("user_test_123", () => {});
    expect(typeof unsub).toBe("function");
    unsub();
  });
});
