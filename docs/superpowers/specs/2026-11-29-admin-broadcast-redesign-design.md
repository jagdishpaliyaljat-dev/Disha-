# Admin Notification & Cloud Broadcast Center Redesign

## 1. Intent & Purpose
The Admin Push Notification & Cloud Broadcast Center (`AdminNotificationBroadcastSection.tsx`) allows administrators to send real-time announcements, exam alerts, test notifications, and study streak reminders to all enrolled students via Supabase Cloud and local offline cache.

The existing interface had several usability friction points:
- 4 separate, mandatory-feeling bilingual text inputs creating excessive cognitive load.
- Lack of modern interactive deep-links (e.g. directly launching the tests tab or practice bank).
- No ability to duplicate or reuse previous successful broadcasts without manually re-typing.
- No search or category filtering in active broadcast history.

This redesign delivers a streamlined, high-efficiency broadcast studio featuring smart 1-click presets, a unified Hindi-first composer with optional English translation, quick emoji toolbar, deep-link action routing, realistic live mobile device simulation, and comprehensive broadcast lifecycle management (search, reuse, and delete).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **High-Velocity Composing:** Admin can trigger a complete, professionally formatted exam or live test broadcast in under 10 seconds using 1-click presets or the quick emoji toolbar.
- **Deep-Link Routing:** Support direct student in-app routing to Live Tests (`tests`), Question Bank (`academic`), Community Leaderboard (`community`), or external official recruitment URLs.
- **Audience & Priority Targeting:** Clear segmentation by target exam (All, RAS, CET, 1st Grade, REET, Police, Patwar) and visual priority tiering (Normal, High, Urgent).
- **Dual Realistic Mobile Preview:** Real-time preview showing both Android Status Bar / Lockscreen push banner and In-App notification list view.
- **Broadcast Lifecycle & Reuse:** Filter active broadcasts by category and search keyword, with 1-click "Reuse / Load in Composer" and permanent deletion.

### Non-Goals
- Third-party push providers (OneSignal, FCM native SDKs) requiring external paid server setups — this continues using the reliable Supabase real-time sync + AppNotification storage architecture.
- Per-user individual push delivery (this is a broadcast system for cohorts and whole audiences; individual user moderation happens via User Detail Drawer).

### Anti-Goals
- Over-complicating the form with unnecessary steps, wizard flows, or confusing modal popups.
- Breaking backwards compatibility with existing rows in Supabase `broadcast_notifications` or student `AppNotification` storage.

---

## 3. Approaches Considered & Selected

| Approach | Description | Trade-offs | Decision |
|---|---|---|---|
| **A. Monolithic Tab Wizard** | Multi-step stepper (Step 1: Content, Step 2: Targeting, Step 3: Action, Step 4: Review). | Heavy, slow for urgent announcements, requires multiple clicks. | **Rejected** |
| **B. Two-Column Studio Layout (Selected)** | Left side: 1-Click Presets + Unified Smart Composer + Deep Links. Right side: Live Dual Phone Simulator. Bottom: Filterable Active Broadcasts Hub with 1-Click Reuse. | Instant feedback, fast 10-second broadcast workflow, zero modal clutter, mobile responsive. | **Selected (Recommended)** |
| **C. Floating Drawer / Modal** | Opening a drawer over the admin tab. | Disruptive to view history while drafting, limited horizontal space for live preview. | **Rejected** |

---

## 4. Key Architectural Decisions

1. **Bilingual Simplification:** Primary title & message in Hindi; optional English translation collapsible accordion or toggle. If English is left blank, fallback gracefully to Hindi so nothing breaks.
2. **Preset Reusability:** 6 curated, production-tested templates that populate Hindi + English + Category + Priority + Action type automatically.
3. **Deep Links:** Expanded `actionType` values: `"none" | "open_tab" | "open_link" | "start_test" | "open_practice"` mapping to student app tabs.
4. **Broadcast History Operations:**
   - 1-Click "Reuse / Resend" clones broadcast properties back into composer state with 1 tap.
   - Live search input + category filter pills.
   - Safe deletion from both Supabase and localStorage.
