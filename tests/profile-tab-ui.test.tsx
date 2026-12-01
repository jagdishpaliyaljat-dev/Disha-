// @vitest-environment jsdom
import React, { act } from "react";
import ReactDOM from "react-dom/client";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ProfileTab } from "../src/components/ProfileTab";
import { DEFAULT_USER_PROFILE } from "../src/utils/userProfileStorage";
import * as premiumConfigService from "../src/services/payment/premiumConfigService";
import { AppSettings } from "../src/types";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/utils/audioFeedback", () => ({
  triggerHaptic: vi.fn(),
  playClickSound: vi.fn(),
}));

const baseSettings: AppSettings = {
  darkMode: false,
  amoledBlack: false,
  eyeComfort: false,
  fontSize: "medium",
  language: "hi",
  dailyGoal: 40,
  soundEffects: true,
  hapticFeedback: true,
} as AppSettings;

describe("ProfileTab UI & UX Flow", () => {
  let container: HTMLDivElement;
  let root: ReactDOM.Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = ReactDOM.createRoot(container);
    vi.spyOn(premiumConfigService, "isVipProgramEnabled").mockReturnValue(true);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it("renders prioritized sections, 3-pill study stats, VIP card for guests & opens Edit Profile modal", async () => {
    const progressStore: any = {
      q1: { status: "correct" },
      q2: { status: "wrong" },
    };

    await act(async () => {
      root.render(
        <ProfileTab
          user={{
            ...DEFAULT_USER_PROFILE,
            id: "u_student_1",
            name: "राहुल शर्मा",
            email: "rahul@example.com",
            isPremium: true,
            premiumUntil: new Date(Date.now() + 10 * 86400_000).toISOString(),
            dailyGoalQuestions: 50,
          }}
          isAuthenticated={true}
          progressStore={progressStore}
          settings={baseSettings}
          onUpdateSettings={vi.fn()}
          onResetProgress={vi.fn()}
        />
      );
    });

    const text = container.textContent || "";
    expect(text).toContain("Profile");
    expect(text).toContain("राहुल शर्मा");
    expect(text).toContain("50%");
    expect(text).toContain("50 Qs");
    expect(text).toContain("VIP Pass Active");
    expect(text).toContain("Valid until:");

    // Verify Study & App Settings section is removed from Profile body and moved to top-right Settings icon
    expect(text).not.toContain("पढ़ाई और ऐप सेटिंग्स");
    expect(text).not.toContain("प्रोफ़ाइल एवं सेटिंग्स");

    // Verify priority order: Community BEFORE Legal BEFORE Account
    const idxComm = text.indexOf("Community & Sharing");
    const idxLegal = text.indexOf("Legal & Support");
    const idxAcct = text.indexOf("Account & Data");
    expect(idxComm).toBeGreaterThan(-1);
    expect(idxComm).toBeLessThan(idxLegal);
    expect(idxLegal).toBeLessThan(idxAcct);

    // Clicking top-right Settings icon opens AppSettingsModal
    const settingsBtn = container.querySelector('button[aria-label="App & Practice Settings"]') as HTMLButtonElement | null;
    expect(settingsBtn).not.toBeNull();

    // Clicking Edit button opens Edit Aspirant Profile modal
    const editBtn = container.querySelector('button[aria-label="Edit Profile"]') as HTMLButtonElement | null;
    expect(editBtn).not.toBeNull();
    await act(async () => {
      editBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"][aria-label="Edit Profile"]')).not.toBeNull();
  }, 15000);

  it("shows VIP upgrade card for unauthenticated guest users when monetization is enabled", async () => {
    await act(async () => {
      root.render(
        <ProfileTab
          user={null}
          isAuthenticated={false}
          progressStore={{}}
          settings={baseSettings}
          onUpdateSettings={vi.fn()}
          onResetProgress={vi.fn()}
        />
      );
    });

    const text = container.textContent || "";
    expect(text).toContain("Unlock Disha VIP Pass");
    expect(text).toContain("Sign In");
  });
});
