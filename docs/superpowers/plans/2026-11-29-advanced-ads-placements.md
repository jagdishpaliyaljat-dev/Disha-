# Advanced AdMob Placements & Complete Admin Control Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement App Open Ads, PDF Download Rewarded Ads, and Native In-Feed Ads in Disha 20-20 with complete remote control from the Admin Panel and VIP subscriber ad exemption.

**Architecture:** Extend `admobService.ts` with App Open lifecycle handling, PDF rewarded unlocking, and Native In-Feed ad support. Create a reusable `<NativeInFeedAdCard />` component for list views. Integrate PDF download rewarded verification into `PDFExportModal.tsx`. Expand `AdminAdMobControlSection.tsx` with dedicated control cards for App Open, PDF Rewarded, and Native In-Feed ads with live test buttons.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Admin Desk"
        AdminUI[AdminAdMobControlSection.tsx] -->|App Open / PDF / Native Config| AdMobService[admobService.ts]
        AdMobService -->|Remote Sync| SupabaseDB[(Supabase Config)]
    end

    subgraph "Student App Lifecycle"
        App[App.tsx] -->|Launch / Resume| AppOpen[App Open Ad Engine]
        PDF[PDFExportModal.tsx] -->|Free Download Click| PdfReward[PDF Rewarded Ad]
        Topics[TopicsTab.tsx] -->|Every Nth Item| NativeCard[NativeInFeedAdCard.tsx]
    end

    AppOpen --> AdMobService
    PdfReward --> AdMobService
    NativeCard --> AdMobService
```

**Tech Stack:** React 19, TypeScript, Capacitor 8 (`@capacitor-community/admob`), Supabase JS, Tailwind CSS, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-advanced-ads-placements-design.md`

## Global Constraints
- Package manager: Strictly `pnpm`.
- Environment: Termux on Android; zero root or sudo commands.
- VIP Exemption: Pro/VIP subscribers must never see App Open, PDF Rewarded, or Native In-Feed ads when `targetAudience` is `free_only`.
- Web/Desktop Fallback: Safe graceful degradation without errors when running outside native Android.

## Review Focus
1. App Open Ads respect `cooldownHours` and do not fire repeatedly on brief task switches.
2. PDF Download initiates immediately upon successful completion of the rewarded video ad.
3. Native In-Feed Ads gracefully render matching the app's visual hierarchy without breaking list index calculations.
4. Admin panel changes sync instantly to Supabase and update active student instances.

---

### Task 1: Extend AdMob Service with App Open, PDF Rewarded & Native In-Feed
- [ ] Add `AppOpenConfig`, `PdfRewardedConfig`, and `NativeInFeedConfig` interfaces to `src/utils/admobService.ts`.
- [ ] Add official Google sample test IDs for App Open (`ca-app-pub-3940256099942544/9257395921`) and Native Ads (`ca-app-pub-3940256099942544/2247696110`).
- [ ] Implement `showAppOpenAd(isProUser)` with cooldown enforcement.
- [ ] Implement `triggerPdfDownloadRewardedAd(onCompleted, isProUser)` for unlocking PDF downloads.
- [ ] Write unit tests in `tests/admob-advanced-service.test.ts` verifying App Open cooldown, PDF unlock flow, and config updates.
- [ ] Verify unit tests pass with `pnpm exec vitest run tests/admob-advanced-service.test.ts`.

### Task 2: Native In-Feed Ad Component & Topic List Integration
- [ ] Create `src/components/ads/NativeInFeedAdCard.tsx` with responsive layout, subtle amber/purple gradient, `प्रायोजित / Ad` badge, and CTA action.
- [ ] Integrate `<NativeInFeedAdCard />` into `src/components/TopicsTab.tsx` subject and chapter list maps at configurable interval (`feedInterval`).
- [ ] Verify list renders cleanly without layout disruption.

### Task 3: PDF Download Rewarded Ad Integration
- [ ] In `src/components/PDFExportModal.tsx`, wrap `handleDownloadPDF` with non-VIP check.
- [ ] If free user and `config.pdfRewarded.enabled`, prompt user to watch 1 short video before download starts.
- [ ] If VIP or admin, proceed directly with zero ads.

### Task 4: App Open Ads Lifecycle Integration
- [ ] In `src/App.tsx`, trigger `showAppOpenAd(isPro)` on app cold start (after 1.5s delay).
- [ ] In `src/App.tsx`, trigger `showAppOpenAd(isPro)` on app resume / foreground if cooldown elapsed.

### Task 5: Admin Panel Control Center Expansion
- [ ] Update `src/components/admin/AdminAdMobControlSection.tsx` with:
  - App Open Ads section (Toggle, Ad Unit ID, Cooldown hours selector, Test button).
  - PDF Download Rewarded Ad section (Toggle, Ad Unit ID, Test button).
  - Native In-Feed Ads section (Toggle, Ad Unit ID, Feed interval selector, Test button).
- [ ] Verify TypeScript compilation with `pnpm exec tsc --noEmit`.

### Task 6: End-to-End Build, Release v1.0.82, & Verification
- [ ] Bump version to `1.0.82` (versionCode 66) in `android/app/build.gradle`, `src/utils/versionUtils.ts`, and `package.json`.
- [ ] Run `pnpm run build` and `pnpm exec cap sync android`.
- [ ] Commit and tag `v1.0.82`.
- [ ] Push to GitHub and monitor GitHub Actions build until release APK is ready.
- [ ] Download `Disha-PYQ-v1.0.82.apk` to `/sdcard/Download/` and verify.
