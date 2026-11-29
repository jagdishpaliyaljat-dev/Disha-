# Google AdMob Setup & Admin Panel Control Center Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate Google AdMob (Banner, Interstitial, and Rewarded Video) into Disha 20-20 with complete remote control from the Admin Panel, live Supabase sync, and VIP user ad exemption.

**Architecture:** A centralized `admobService.ts` encapsulates the `@capacitor-community/admob` bridge, cloud configuration synchronization, frequency capping, and ad lifecycle. An admin control desk (`AdminAdMobControlSection.tsx`) allows admins to toggle ads, adjust placement frequencies, switch between Google Test Mode and Production Mode, and trigger test ads. The main app (`App.tsx` and session handlers) consumes the service to show banners, trigger interstitials at quiz completions, and offer rewarded video ads for extra AI doubt solver credits.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Admin Desk"
        AdminUI[AdminAdMobControlSection.tsx]
        AdminUI -->|Update Settings| ConfigService[admobService.ts]
        ConfigService -->|Cloud Sync| SupabaseDB[(Supabase Config)]
    end

    subgraph "Core Service"
        ConfigService -->|Local Cache| LocalStorage[(Local Storage)]
        ConfigService -->|Ad Operations| NativeBridge[@capacitor-community/admob]
    end

    subgraph "Student App Lifecycle"
        App[App.tsx / Quiz Sessions] -->|Check Rules| ConfigService
        App -->|Show Banner| NativeBridge
        App -->|Quiz Finish Interstitial| NativeBridge
        App -->|Rewarded Video Doubts| NativeBridge
    end
```

**Tech Stack:** React 19, TypeScript, Capacitor 8 (`@capacitor-community/admob` v8.5.1), Supabase JS, Tailwind CSS, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-google-admob-admin-control-design.md`

## Global Constraints
- Package manager: Strictly `pnpm` (no `npm` or unauthorized package installs).
- Environment: Termux on Android; zero root or sudo commands.
- Web/Desktop Fallback: Zero crashes or unhandled rejections when running in non-native (browser) mode.
- Non-Intrusive UX: Ads must never render over active timed quiz questions or live battle interfaces.
- VIP Exemption: Pro/VIP subscribers must automatically receive zero ads when targetAudience is set to `free_only`.

## Review Focus
1. Non-native browser gracefully bypasses AdMob native calls with clear logger outputs.
2. Interstitial frequency counter correctly respects `frequencyEveryNQuizzes` and `cooldownSeconds`.
3. Test Mode strictly serves Google official test ad unit IDs to prevent account suspension.
4. Admin panel live changes reflect immediately (0ms) and persist to Supabase.
5. AndroidManifest.xml contains valid Google AdMob application metadata without breaking builds.

---

### Task 1: Core AdMob Service & Cloud Storage
- [ ] Install `@capacitor-community/admob` via `pnpm add @capacitor-community/admob`.
- [ ] Create `src/utils/admobService.ts` with TypeScript types (`AdMobConfig`, `AdPlacementConfig`, `AdMobReward`).
- [ ] Implement default Google Test IDs, local caching, and Supabase cloud sync (`loadAdMobConfig`, `saveAdMobConfig`).
- [ ] Implement native AdMob initialization, banner control, interstitial with frequency/cooldown logic, and rewarded ads.
- [ ] Write unit tests in `tests/admob-service.test.ts` verifying config loading, test-mode defaults, frequency gating, and VIP exemption.
- [ ] Verify tests pass with `pnpm exec vitest run tests/admob-service.test.ts`.

### Task 2: Android Native Configuration & Capacitor Sync
- [ ] Add Google Mobile Ads application ID and delay init metadata in `android/app/src/main/AndroidManifest.xml`.
- [ ] Run `pnpm exec cap sync android` to sync Capacitor plugins.
- [ ] Verify `android/app/build.gradle` and native project integrity.

### Task 3: Admin Panel AdMob Control Center
- [ ] Create `src/components/admin/AdminAdMobControlSection.tsx` with:
  - Master Kill-Switch card with active status badge.
  - Environment Mode switcher (Google Test Mode vs Live Production Mode).
  - Ad Unit ID input fields with quick "Reset to Test IDs" action.
  - Placement & Frequency controls (Banner toggles, Interstitial frequency & cooldown, Rewarded doubts).
  - Audience targeting (Free Users Only vs All Users).
  - Live in-app test buttons (Test Banner, Test Interstitial, Test Rewarded).
  - "Save & Sync to Cloud" with feedback toast.
- [ ] Integrate into `src/components/AdminTab.tsx` under Cloud & System Settings tab bar.
- [ ] Verify TypeScript compilation with `pnpm exec tsc --noEmit`.

### Task 4: Student App Integration (Banners, Interstitials, Rewarded)
- [ ] Initialize AdMob service on app start in `src/App.tsx` if enabled and user is free tier.
- [ ] Wire bottom banner ad lifecycle (showing on Home / Result screens, hiding during active sessions).
- [ ] Wire interstitial ad trigger on quiz session completion in `handleCloseSession` / `MCQSessionModal`.
- [ ] Connect rewarded video ad trigger in AI Doubt Solver modal (`DishaAITutorModal.tsx`) to replenish free queries.
- [ ] Verify complete integration with vitest suite and `tsc --noEmit`.

### Task 5: End-to-End Build, Release v1.0.79, & Verification
- [ ] Version bump to `1.0.79` (versionCode 65) in `android/app/build.gradle` and `src/utils/versionUtils.ts`.
- [ ] Build web assets with `pnpm run build` and sync with `pnpm exec cap sync android`.
- [ ] Commit changes with descriptive commit message and push to GitHub repository.
- [ ] Monitor GitHub Actions release build until completion.
- [ ] Download compiled release APK `Disha-PYQ-v1.0.79.apk` to `/sdcard/Download/` and verify.
