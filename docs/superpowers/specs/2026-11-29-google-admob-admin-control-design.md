# Google AdMob Setup & Admin Panel Control Center - Design Spec

**Date:** 2026-11-29  
**Target App:** Disha 20-20 Exam Prep (Android / Web)  
**Status:** Approved by User  

---

## 1. Executive Summary & Goals
The objective is to integrate **Google AdMob (Google Ads)** into the Disha 20-20 mobile app with **100% remote management and control directly from the Admin Panel**. The admin can toggle ads ON/OFF, switch between Google Test Mode and Production Mode, configure Ad Unit IDs on the fly, adjust placement and frequency caps, exempt VIP/Pro subscribers, and test ads in real-time without releasing a new APK each time ad settings change.

---

## 2. Supported Ad Formats

1. **Banner Ads:**
   - Position: Bottom Center (adaptive / standard 320x50 banner).
   - Placements: Home screen, Test result / completion screen, Question bank.
   - Auto-hides when user is taking a timed test or live battle to prevent accidental touches.

2. **Interstitial Ads (Full Screen):**
   - Natural break point: After quiz/practice test submission or session close.
   - Smart Frequency Capping: Show after every *N* completed quizzes (e.g., default: 2 quizzes) with a minimum cooldown timer (e.g., default: 180 seconds) to ensure student experience remains clean and unhampered.

3. **Rewarded Video Ads:**
   - Value Exchange: Students voluntarily choose to watch a video ad to earn rewards:
     - Example: Earn +5 Free AI Doubt Solver Queries
     - Example: Unlock 1 Premium/Locked Practice Test
     - Example: Earn 50 Battle Coins

---

## 3. Admin Panel Control Center (`AdminAdMobControlSection.tsx`)

Accessible in **Admin Panel ➔ System Settings ➔ Google AdMob Ads**:

### 3.1 Master Kill-Switch
- **Global AdMob Toggle:** 1-Click Master ON / OFF switch for all ads throughout the entire app.
- **Audience Targeting:**
  - `Free Users Only` (Default & Highly Recommended): Paid VIP / Pro subscribers never see ads, providing strong incentive to purchase premium plans.
  - `All Users`: Shows ads to everyone regardless of subscription tier.

### 3.2 Environment Mode & Ad Unit IDs
- **Mode Toggle:** `Google Test Mode` vs `Production Mode`.
  - When *Google Test Mode* is selected, official Google Sample Ad IDs are active:
    - Sample App ID: `ca-app-pub-3940256099942544~3347511713`
    - Banner Test ID: `ca-app-pub-3940256099942544/6300978111`
    - Interstitial Test ID: `ca-app-pub-3940256099942544/1033173712`
    - Rewarded Test ID: `ca-app-pub-3940256099942544/5224354917`
  - In *Production Mode*, admin inputs their approved live Google AdMob App & Unit IDs.
  - "Reset to Google Test IDs" quick action button.

### 3.3 Placement & Frequency Controls
- **Banner Configuration:**
  - Enable/Disable Banners
  - Show on Home Screen (Yes/No)
  - Show on Quiz Results Screen (Yes/No)
- **Interstitial Configuration:**
  - Enable/Disable Interstitial Ads
  - Frequency: Show every `1`, `2`, `3`, or `5` completed quizzes
  - Cooldown timer: Slider (60s to 600s, default 180s)
- **Rewarded Video Configuration:**
  - Enable/Disable Rewarded Ads
  - Reward Type: `AI Doubts (+5)` / `Mock Test Unlock` / `Battle Coins (+50)`

### 3.4 Live Diagnostics & In-App Testing
- Admin test triggers inside the control desk:
  - `Test Show Banner` / `Hide Banner`
  - `Test Trigger Interstitial`
  - `Test Trigger Rewarded Ad`
- Visual status pills: SDK Initialized, Platform (Android Native vs Web Preview), Active Mode (Test vs Live).

### 3.5 Cloud Persistence & Instant Sync
- Cloud storage under Supabase configuration table (`app_admob_config` / `app_config`).
- Local persistent cache in `localStorage` (`disha_admob_config_v1`) for offline safety.
- 0ms local reflection when saving from Admin Panel.

---

## 4. Technical Architecture & Plugins

```mermaid
graph TD
    Admin[Admin Panel: Google AdMob Desk] -->|Save Config| Supabase[(Supabase Cloud Sync)]
    Admin -->|0ms Local Reflection| LocalStore[(Local Storage Cache)]
    Supabase -->|Realtime / On-Mount| StudentApp[Student App Instance]
    LocalStore --> StudentApp
    StudentApp --> AdMobService[admobService.ts]
    AdMobService -->|Capacitor Bridge| NativeAdMob[@capacitor-community/admob]
    NativeAdMob -->|Android Native| GooglePlayServices[Google Mobile Ads SDK]
```

- **Plugin:** `@capacitor-community/admob` (v8.5.1, Capacitor 8 compatible).
- **Android Manifest:**
  - Adds `com.google.android.gms.ads.APPLICATION_ID` meta-data.
  - Adds `com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT` meta-data.
- **Graceful Web Fallback:** If running on Web/Desktop browser, native AdMob calls are bypassed gracefully without runtime errors or console spam.
