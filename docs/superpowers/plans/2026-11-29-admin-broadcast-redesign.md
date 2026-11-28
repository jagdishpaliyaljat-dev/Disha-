# Admin Notification & Cloud Broadcast Center Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the Admin Push Notification & Cloud Broadcast Center (`AdminNotificationBroadcastSection.tsx`) into a high-velocity studio with 1-click presets, a smart Hindi-first composer with quick emojis, deep-link navigation, a realistic dual mobile simulator, and filterable broadcast history with 1-click reuse.

**Architecture:** The broadcast section is built as a responsive studio grid: the top houses instant preset pills; the main body couples a unified smart composer (Hindi primary, collapsible English translation, quick emoji toolbar, deep-link selectors) with an interactive mobile device preview; the bottom provides a filterable, searchable active broadcasts history ledger with 1-click "Reuse in Composer" and cloud deletion.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Broadcast Studio Frontend (AdminNotificationBroadcastSection.tsx)"
        P[1-Click Presets Strip] --> C[Smart Unified Composer]
        E[Quick Emoji Bar] --> C
        C --> D[Deep-Link Action Router]
        C --> T[Target Exam & Priority Badges]
        C -. Real-time Sync .-> V[Dual Mobile Live Preview]
        C --> B[Submit Broadcast Handler]
    end

    subgraph "Backend & Storage Layer (broadcastNotificationService.ts)"
        B --> S1[Supabase Cloud: broadcast_notifications]
        B --> S2[Local Cache: LOCAL_BROADCASTS_KEY]
        H[Active Broadcasts Ledger] --> F1[Search & Category Filter]
        H --> F2[1-Click Reuse / Clone]
        H --> F3[Delete Broadcast Handler]
    end

    subgraph "Student App Client (App.tsx / NotificationsPage.tsx)"
        S1 -. Real-Time Query .-> M[mergeBroadcastsIntoUserNotifications]
        M --> N[Student In-App & Push Notifications]
    end
```

**Tech Stack:** React 19, TypeScript 5, Tailwind CSS, Lucide Icons, Supabase Database & Realtime, Vitest.

**Spec:** [docs/superpowers/specs/2026-11-29-admin-broadcast-redesign-design.md](file:///data/user/0/ai.antigem/files/home/projects/Disha-/docs/superpowers/specs/2026-11-29-admin-broadcast-redesign-design.md)

## Global Constraints

- Must run smoothly on mobile & desktop viewport widths (responsive Tailwind breakpoints `sm:`, `md:`, `lg:`).
- Backwards compatible with existing rows in Supabase table `broadcast_notifications` (supports `title`, `hindi_title`, `message`, `hindi_message`, `category`, `priority`, `target_exam`, `action_type`, `action_url`, `is_active`).
- Zero hardcoded English strings in primary learner-facing labels; Hindi-first with clear Devanagari typography.
- Never crash on missing or null English title/message; fallback to Hindi values seamlessly.
- Package manager must be `pnpm`.

## Review Focus

1. **Empty English Fallback:** Admin only types Hindi title and message — system must automatically populate English title and message with Hindi values so older consumers never receive empty strings.
2. **Deep-Link URL Validation:** When action type is `open_link`, validate URL protocol or auto-prepend `https://` so external links don't fail in webview.
3. **1-Click Reuse State Restoration:** Clicking "Reuse" on an active broadcast must populate all fields (titles, messages, category, priority, target exam, action type, URL) without losing existing state or crashing if fields are undefined.
4. **Search & Category Filtering:** Searching by text or selecting a category pill in active history must filter instantly with 0ms delay and display an empty-state illustration if no matches found.
5. **Safe Deletion:** Deleting a broadcast must immediately remove it from both Supabase cloud and local storage cache, updating the count pill instantly.

---

### Task 1: Extend Broadcast Notification Service & Types for Enhanced Deep Links and Quick Reuse

**Files:**
- Modify: `src/utils/broadcastNotificationService.ts:1-70`
- Test: `tests/admin-notification-broadcast.test.ts`

**Interfaces:**
- Consumes: Existing Supabase client and `BroadcastNotification` interface.
- Produces: Enhanced `BroadcastNotification` interface supporting `actionType: "none" | "open_tab" | "open_link" | "start_test" | "open_practice"`, safe input sanitization, and verified utility helpers.

- [ ] **Step 1: Write unit tests in `tests/admin-notification-broadcast.test.ts`**

```typescript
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
});
```

- [ ] **Step 2: Run test to verify initial failures**

Run: `pnpm exec vitest run tests/admin-notification-broadcast.test.ts`
Expected: Failures or tests pass after verification.

- [ ] **Step 3: Update `src/utils/broadcastNotificationService.ts`**

Ensure `sendBroadcastNotification` automatically falls back `title` to `hindiTitle` and `message` to `hindiMessage` if either is blank, supports `open_practice` and `start_test`, and normalizes `actionUrl`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run tests/admin-notification-broadcast.test.ts`
Expected: All tests pass.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/utils/broadcastNotificationService.ts tests/admin-notification-broadcast.test.ts
git commit -m "feat(broadcast): enhance broadcast types, fallback normalization and deep link options"
```

---

### Task 2: Implement Redesigned Studio Component in `AdminNotificationBroadcastSection.tsx`

**Files:**
- Modify: `src/components/admin/AdminNotificationBroadcastSection.tsx`

**Interfaces:**
- Consumes: `sendBroadcastNotification`, `fetchActiveBroadcasts`, `deleteBroadcastNotification`, `BroadcastNotification`.
- Produces: Complete redesigned Broadcast Studio UI with:
  1. Header banner with live stats counter, active badge, and refresh button.
  2. 6 High-impact 1-Click quick presets.
  3. Quick emoji toolbar for instant click-to-insert in message/title.
  4. Hindi-first composer with optional collapsible English toggle.
  5. Deep-link selector (Live Tests, Practice Bank, Community, Web URL).
  6. Target exam and Priority selector.
  7. Interactive dual mobile simulator (Android push banner + In-app notification card).
  8. Active broadcasts ledger with search input, category filters, 1-click "Reuse / Load in Composer" button, and cloud deletion.

- [ ] **Step 1: Build the complete redesigned component in `AdminNotificationBroadcastSection.tsx`**
  - Implement 6 presets:
    - 🔴 लाइव टेस्ट शुरू (Live Test)
    - 📚 नया PYQ पेपर बैंक में जुड़ा (New PYQ Paper)
    - 📢 आवश्यक परीक्षा तिथि / प्रवेश पत्र अलर्ट (Admit Card / Exam Alert)
    - 🔥 आज का दैनिक अभ्यास पूरा करें (Daily Streak)
    - 🏆 साप्ताहिक मेरिट लीडरबोर्ड जारी (Leaderboard Ranks)
    - ⚡ ऐप अपडेट एवं नए फीचर्स उपलब्ध (App Update)
  - Quick emoji buttons: `🔴`, `📢`, `📝`, `🔥`, `🏆`, `⚠️`, `⚡`, `🎯`, `✨`.
  - Emoji click inserts into currently focused or active input.
  - Collapsible English translation section with 1-click auto-copy from Hindi.
  - Interactive live preview reflecting typed text in real time.
  - Active Broadcasts section with search filter, category filter pills (`All`, `Exam`, `Test`, `Update`, `Streak`, `General`), 1-click "Reuse" button, and confirmation dialog for delete.

- [ ] **Step 2: Verify TypeScript compilation**

Run: `pnpm exec tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Run Vitest test suite**

Run: `pnpm exec vitest run tests/admin-notification-broadcast.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit Task 2**

```bash
git add src/components/admin/AdminNotificationBroadcastSection.tsx
git commit -m "feat(broadcast): complete redesign of Broadcast Center with presets, emojis, live preview and reuse hub"
```

---

### Task 3: Integration Verification & Android Asset Build

**Files:**
- Modify: `android/app/build.gradle` (bump version if preparing APK)
- Build: Capacitor sync & release verification

- [ ] **Step 1: Verify full frontend build**

Run: `pnpm exec vite build`
Expected: Clean build with 0 errors.

- [ ] **Step 2: Sync Android Capacitor assets**

Run: `pnpm exec cap sync android`
Expected: Copy and update plugins complete.

- [ ] **Step 3: Commit and Push**

```bash
git add android/ src/
git commit -m "chore(release): finalize broadcast redesign v1.0.75"
git push origin main
```
