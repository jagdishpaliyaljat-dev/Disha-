# Advanced AdMob Placements & Admin Control Center - Design Spec

**Date:** 2026-11-29  
**Target App:** Disha 20-20 Exam Prep (Android / Web)  
**Status:** Approved by User  

---

## 1. Executive Summary
Expand the Google AdMob integration in Disha 20-20 with three high-eCPM, policy-compliant ad placements, all fully controlled and customizable from the Admin Panel:
1. **App Open Ads:** Displayed on cold launch and app resume from background with customizable cooldown hours.
2. **PDF Download Rewarded Ads:** Free users voluntarily watch a short video ad to unlock and download printable question bank PDFs with answer keys, while VIP/Pro subscribers download instantly with zero ads.
3. **Native In-Feed Ads:** Sponsored native cards elegantly embedded inside topic and chapter lists (e.g. every 6th or 8th card) matching the app design for 3x higher CTR.

---

## 2. Placements & Technical Behavior

### 2.1 App Open Ads
- **Trigger:**
  - App cold launch (after initial UI load).
  - App resume from background when `document.visibilityState === 'visible'` and elapsed time exceeds `cooldownHours`.
- **Google Sample Test ID (Android):** `ca-app-pub-3940256099942544/9257395921`.
- **Native Implementation:**
  - Uses `AdMob.loadAppOpen({ adId, isTesting })` and `AdMob.showAppOpen()`.
  - Non-native web fallback: Logs mock preview cleanly without errors.
- **Admin Controls:**
  - Enable/Disable Toggle.
  - Custom App Open Ad Unit ID input.
  - Cooldown Selector: `1 Hour`, `2 Hours`, `4 Hours`, `8 Hours`.
  - Live Admin Test Button: `Test Trigger App Open Ad`.

### 2.2 PDF Download Rewarded Ads
- **Trigger:**
  - Inside `PDFExportModal.tsx` when a non-VIP user clicks `Generate & Download PDF`.
  - Prompt: Dialog explaining "Watch 1 short sponsor video to download your printable PDF with answer key".
  - VIP / Pro users bypass the ad completely.
- **Google Sample Test ID (Android):** `ca-app-pub-3940256099942544/5224354917`.
- **Native Implementation:**
  - Calls `triggerRewardedAd` or dedicated PDF rewarded ad unit. Upon `Rewarded` event, download proceeds automatically.
- **Admin Controls:**
  - Enable/Disable Toggle.
  - Dedicated Ad Unit ID (or inherits global rewarded unit ID).
  - Live Admin Test Button: `Simulate PDF Unlock Ad`.

### 2.3 Native In-Feed Ads
- **Trigger:**
  - Embedded in `TopicsTab.tsx` subject/chapter/topic lists at interval specified by `feedInterval` (default: every 6th item).
- **Google Sample Test ID (Android):** `ca-app-pub-3940256099942544/2247696110`.
- **Card Design (`<NativeInFeedAdCard />`):**
  - Sleek container styled with Disha theme, subtle amber/purple border, `प्रायोजित / Ad` badge.
  - Promotes Disha VIP Test Series or native Google ad content.
  - Dismissible or collapsible for user convenience.
- **Admin Controls:**
  - Enable/Disable Toggle.
  - Feed Interval Selector: Every `4`, `6`, `8`, or `10` items.
  - Display switches: Show in Topics list (Yes/No), Show in Chapters list (Yes/No).

---

## 3. Cloud Storage & Admin Integration
- Stored under Supabase `app_system_configs` table (`id: 'admob'`) and cached locally in `localStorage` (`disha_admob_config_v1`).
- Admin Panel desk (`AdminAdMobControlSection.tsx`) receives new cards for each placement format with live test buttons and 0ms reflection.
