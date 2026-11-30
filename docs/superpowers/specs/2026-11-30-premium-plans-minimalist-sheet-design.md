# Design Document: Minimalist High-Speed Premium Plans Sheet (1-Tap Checkout)

## 1. Intent & Purpose
Design a brand-aligned, high-converting, minimal bottom-sheet style Premium Upgrade UI for Disha (`PremiumUpgradeModal.tsx`) with zero visual clutter, 100% brand color cohesion, and robust backend synchronization for payments.

## 2. Brand Visual Identity & Styling
- **Primary Brand Purple**: `#7045D8` with deep indigo accent `#5B32BF` and soft purple `#8B5CF6`.
- **VIP Accent Gold**: `#F59E0B` to `#FBBF24` (Royal Amber Gold) for VIP crowns, best-value highlights, and high-visibility CTAs.
- **Card Backgrounds**:
  - Light mode: Clean white `#FFFFFF` / `#FAF8FF` with crisp borders `border-purple-200/80` and subtle elevation.
  - Dark mode: `#130E26` and `#1B1536` with glowing accent borders `border-[#7045D8]/30`.
- **Form Factor**: Clean, mobile thumb-friendly bottom-sheet / floating card that requires zero vertical scrolling on standard mobile screens.

## 3. UI Structure (Approach 3: Minimalist 1-Tap Sheet)
1. **Compact Header**:
   - Small crown badge: `👑 Disha VIP Pass` with close button.
   - 1-line punchy headline: *"परीक्षा की पूरी तैयारी, बिना किसी रुकावट के"*
2. **Three High-Impact Radio Tiles (No Scroll)**:
   - **Tile 1: 1-Week Trial (₹1)**:
     - Title: "7 दिन ट्रायल"
     - Subtitle: "₹1 ऑटो-पे मैंडेट"
     - Pill: "⚡ टेस्ट ड्राइव"
   - **Tile 2: Monthly (₹10)**:
     - Title: "1 माह पास"
     - Subtitle: "₹10 / 30 दिन"
     - Pill: "रिवीजन"
   - **Tile 3: Yearly Master Pass (₹149) [Default Selected]**:
     - Title: "12 माह वार्षिक पास"
     - Subtitle: "₹149 / वर्ष (सिर्फ ₹12/माह)"
     - Badge: "⭐ सर्वोत्तम मूल्य (Best Value)" in radiant Amber Gold.
3. **Core VIP Benefits (4 Quick Bullets with Icons)**:
   - 20,000+ Previous Year Questions + Full Solutions
   - 100% Ad-Free uninterrupted study experience
   - 24×7 Disha AI Tutor & Live 1v1 Battle
   - State Merit Rank & Unlimited PDF Export
4. **Primary CTA Button (Instant 1-Tap Action)**:
   - Dynamic label reflecting selected plan: e.g., `₹149 में VIP पास अनलॉक करें ➔`
   - Direct launch via Chrome Custom Tabs / external browser with official whitelisted domain (`disha-2020.vercel.app/checkout.html`).
   - Auto-return redirect to `disha2020://payment-callback` upon completion.
5. **Trust & Security Footer**:
   - `🔒 256-Bit Bank Encrypted | Instant VIP Activation`

## 4. Backend & State Integration
1. **Cloud Plans & Dynamic Sync**:
   - Reads active plans from Supabase `app_settings` (`premium_plans_config`).
   - Realtime event listener `disha_premium_config_updated` updates UI instantaneously if admin alters features or tags.
   - Offline fallback guarantees instant display even with 0 network delay.
2. **Payment Flow Execution**:
   - Calls `initiateCashfreePayment(planId, user)`:
     - Edge Function `create-cashfree-order` creates order / subscription session.
     - Opens official Cashfree hosted checkout in Chrome Custom Tabs.
     - On completion, `payment-return.html` deep links to `disha2020://payment-callback`.
     - `App.tsx` captures callback, calls `verifyCashfreeOrder` / `verifyCashfreeSubscription`.
     - Supabase Realtime channel on `orders` and `user_subscriptions` ensures zero-click automatic activation.
3. **Guardrails & Constraints**:
   - Prices remain strictly untouched: ₹1 (trial), ₹10 (monthly), ₹149 (yearly).
   - Zero hardcoded API keys or secrets in client code.
   - Server-side verification only (no client-side bypass).

## 5. Approaches Considered
- **Approach 1**: Modern Royal Bento Showcase (Rich, multi-section cards, requires scrolling on smaller screens).
- **Approach 2**: Interactive Feature Comparison Matrix (Tabbed comparison with tick/cross table).
- **Approach 3 (Selected)**: Minimalist High-Speed Sheet (Ultra-clean 1-Tap checkout, mobile thumb-optimized, zero unnecessary scroll, brand colors `#7045D8` & amber gold).
