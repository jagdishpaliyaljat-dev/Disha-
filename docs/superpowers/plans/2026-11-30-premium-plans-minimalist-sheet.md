# Minimalist High-Speed Premium Plans Sheet (1-Tap Checkout) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completely redesign the student-facing Premium Plans UI into an ultra-clean, high-speed 1-Tap checkout sheet styled strictly with Disha brand colors (`#7045D8`, `#5B32BF`, and Royal Amber Gold `#F59E0B`), backed by Supabase Realtime synchronization and Cashfree hosted checkout.

**Architecture:** The UI is rendered via `PremiumUpgradeModal.tsx`, pulling live plan definitions from `premiumConfigService.ts` (cached locally and refreshed from Supabase Cloud `app_settings`). Upon selecting a plan, the 1-Tap CTA initiates Cashfree checkout in Chrome Custom Tabs (`disha-2020.vercel.app/checkout.html`), which deep-links back to `disha2020://payment-callback` upon payment completion for automatic server-side verification and instant VIP activation.

**Architecture Diagram:**

```mermaid
graph TD
    A[Student opens Premium Modal] --> B[Fetch / Sync Plans from Cloud]
    B --> C[Render Minimalist 1-Tap Sheet UI]
    C -->|Selects Plan| D[Selected Tier: Trial / Monthly / Yearly]
    D -->|Taps 1-Tap CTA| E[initiateCashfreePayment]
    E --> F[Chrome Custom Tabs: disha-2020.vercel.app]
    F -->|Payment Success| G[payment-return.html: disha2020://payment-callback]
    G --> H[App.tsx appUrlOpen Intercept]
    H --> I[verifyCashfreeOrder / verifyCashfreeSubscription]
    I --> J[Instant VIP Pass Activation 🎉]
```

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Lucide Icons, Motion (Framer Motion), Capacitor 8 (@capacitor/browser, @capacitor/app), Supabase Realtime.

**Spec:** [2026-11-30-premium-plans-minimalist-sheet-design.md](file:///data/user/0/ai.antigem/files/home/projects/Disha-/docs/superpowers/specs/2026-11-30-premium-plans-minimalist-sheet-design.md)

## Global Constraints

- **Prices strictly immutable**: 7-Day Trial ₹1, Monthly ₹10, Yearly ₹149.
- **Brand Colors**: Disha Purple `#7045D8`, Deep Indigo `#5B32BF`, Accent Amber Gold `#F59E0B` / `#FBBF24`.
- **Zero localhost origin for checkout**: Must open via Chrome Custom Tabs on whitelisted domain (`disha-2020.vercel.app`).
- **Server verification mandatory**: Premium unlocks only via `verify-cashfree-order` or webhook, never client-side flags alone.
- **Package Manager**: Use `pnpm` exclusively.

## Review Focus

1. **Mobile No-Scroll Fit**: Sheet must comfortably display header, 3 plan tiles, 4 feature bullets, and CTA on mobile viewports without clipped action buttons.
2. **High-Contrast Dark & Light Mode**: Radio cards, text, and badges must meet WCAG AAA readability in both light (`#FAF8FF`) and dark (`#130E26`) modes.
3. **Smooth Selection Transitions**: Switching plans must immediately update radio checkmarks and update the dynamic CTA text with the chosen amount.
4. **Resilience to Network Drops**: Cached local plans must render instantly (0ms) even if offline or before cloud handshake resolves.
5. **No Double-Submission**: CTA button must disable and indicate loading spinner during order initiation.

---

### Task 1: Enhance Plan Config Service & Unit Tests

**Files:**
- Modify: `src/services/payment/premiumConfigService.ts`
- Test: `tests/premium-plans-config.test.ts`

**Interfaces:**
- Consumes: `DEFAULT_PREMIUM_PLANS` from `premiumConfigService.ts`
- Produces: `formatPlanSubtitle(plan)`, `getRecommendedPlan(plans)` helpers

- [ ] **Step 1: Write unit tests in `tests/premium-plans-config.test.ts`**
  Cover `formatPlanSubtitle`, `getRecommendedPlan`, and default plan price integrity (₹1, ₹10, ₹149).
- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm vitest run tests/premium-plans-config.test.ts`
- [ ] **Step 3: Implement helper methods in `src/services/payment/premiumConfigService.ts`**
  Add `formatPlanSubtitle` and `getRecommendedPlan` with clean Hindi/English formatting.
- [ ] **Step 4: Run test to verify it passes**
  Run: `pnpm vitest run tests/premium-plans-config.test.ts`
- [ ] **Step 5: Commit**
  ```bash
  git add tests/premium-plans-config.test.ts src/services/payment/premiumConfigService.ts
  git commit -m "feat(payment): add plan subtitle formatters and recommendation helpers"
  ```

---

### Task 2: Completely Redesign `PremiumUpgradeModal.tsx` (Minimalist 1-Tap Sheet)

**Files:**
- Modify: `src/components/payment/PremiumUpgradeModal.tsx`

**Interfaces:**
- Consumes: `initiateCashfreePayment`, `openCashfreeCheckoutUrl`, `formatPlanSubtitle`, `usePremium`
- Produces: Minimalist High-Speed Sheet UI with brand colors and 1-tap checkout CTA

- [ ] **Step 1: Overhaul JSX structure of `PremiumUpgradeModal.tsx`**
  - Implement compact royal header with Crown emblem (`👑 Disha VIP Pass`) and close button.
  - Render 3 sleek radio cards with custom checkmark, price, strike price, and "सर्वोत्तम मूल्य / Best Value" amber badge for Yearly.
  - Render 4 essential VIP benefit bullets with check icons.
  - Implement full-width 1-Tap CTA button with dynamic price label (`₹${selectedPlan.amount} में VIP पास अनलॉक करें ➔`).
  - Implement security trust badges (`🔒 256-Bit Bank Encrypted | Instant VIP Activation`).
- [ ] **Step 2: Verify responsive styling in Light and Dark Modes**
  Ensure dark mode uses `#130E26` / `#1B1536` with `#7045D8` accents, and light mode uses `#FAF8FF` with crisp borders.
- [ ] **Step 3: Run existing payment tests to ensure zero regression**
  Run: `pnpm vitest run tests/cashfree-in-app-checkout.test.ts`
- [ ] **Step 4: Commit**
  ```bash
  git add src/components/payment/PremiumUpgradeModal.tsx
  git commit -m "feat(ui): redesign premium plans modal with minimalist 1-tap checkout and brand styling"
  ```

---

### Task 3: Build Web & Sync to Android

**Files:**
- Modify: `android/app/build.gradle` (bump versionCode and versionName if appropriate)
- Output: `dist/`, Android web assets

- [ ] **Step 1: Execute production web build**
  Run: `pnpm run build`
- [ ] **Step 2: Sync Capacitor Android assets**
  Run: `pnpm exec cap sync android`
- [ ] **Step 3: Run full vitest suite on payment & plans**
  Run: `pnpm vitest run tests/cashfree-in-app-checkout.test.ts tests/premium-plans-config.test.ts`
- [ ] **Step 4: Assemble Android Debug APK**
  Run: `cd android && ./gradlew assembleDebug -Dorg.gradle.jvmargs="-Xmx1024m -XX:MaxMetaspaceSize=384m" --no-daemon`
- [ ] **Step 5: Copy new APK and commit/push to all 3 remotes**
  Copy to `release-v1.0.99/` and push to `origin`, `neworigin`, `web-origin`.
