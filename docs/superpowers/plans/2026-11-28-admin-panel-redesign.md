# Admin Panel Complete UI Redesign & Feature Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completely redesign the Disha PYQ Admin Panel into a world-class, professional executive console by reorganizing 25+ features into 6 clean, logical pillars, eliminating all duplicate buttons, cards, and scanner widgets, and applying a cohesive Disha brand aesthetic (Burgundy `#800020`, Gold `#F59E0B`, crisp modern slate borders and typography).

**Architecture:** Refactor `src/components/AdminTab.tsx` and create a modular navigation/header architecture. The 16 fragmented sidebar items and redundant in-page action grids are consolidated into 6 unified pillars: Dashboard, Academic Hub, Tests & Battles, Editorial & Users, Disha AI Engine, and Cloud & System Settings. Deep-link backward compatibility is maintained via an authoritative route resolver.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Admin Panel Console (v1.0.69)"
        Header["Admin Header (Profile, Return to App, Sync Pill, Mobile Menu)"]
        Sidebar["Executive Collapsible Sidebar (6 Pillars)"]
        
        Sidebar --> P1["1. Dashboard & Metrics"]
        Sidebar --> P2["2. Academic Hub"]
        Sidebar --> P3["3. Tests & Live Battles"]
        Sidebar --> P4["4. Editorial & Users"]
        Sidebar --> P5["5. Disha AI Engine"]
        Sidebar --> P6["6. Cloud & System Settings"]
        
        P1 --> Sub1["Overview · Analytics · Heatmap · Quick Access"]
        P2 --> Sub2["Syllabus Tree · Question Directory · Unified Import Hub · Content QA & Health · Review Queue"]
        P3 --> Sub3["Live Mocks · PYQ Vault · Coaching Hierarchy · Battle Telemetry · Merit PDF"]
        P4 --> Sub4["News & Articles · App Banners · Students Directory · Doubts Desk · Broadcasts · Inquiries"]
        P5 --> Sub5["Token Consumption · Latency · API Key Rotation"]
        P6 --> Sub6["Postgres Explorer · Feature Toggles & Ads · Config/Maintenance · Leaderboard · Staff RBAC · Backups · Crash Sentry"]
    end
```

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Lucide React, Vitest, Supabase JS.

**Spec:** User directive: "admin penal completely Re design UI, all features arrangment properly, fix jo duble functions hai remove it, prophenal UI admin penal".

## Global Constraints

- Preserve all existing admin functionality, callbacks, and modals without breaking any feature.
- Zero duplicate buttons or redundant card grids (specifically in Question Repository and Diagnostics).
- Strict adherence to Disha brand styling (`#800020` Burgundy, `#F59E0B` Amber, dark/light contrast).
- Full mobile responsiveness: drawer on mobile/tablet, collapsible sidebar on desktop.
- Retain deep linking support for query params (e.g., `?section=syllabus` automatically maps to `academic` with `syllabus` subtab).
- Pass all unit tests (`vitest`), TypeScript check (`tsc --noEmit`), and production build (`vite build`).

---

### Task 1: Pillar Architecture & Backward-Compatible Route Resolver
- [ ] Define the 6 clean pillar types in `src/components/AdminTab.tsx` (`"dashboard" | "academic" | "tests" | "editorial" | "ai" | "system"`).
- [ ] Implement URL resolver mapping legacy `?section=...` and paths to the new 6-pillar state and active subtab.
- [ ] Reorganize `categorizedNavGroups` into the 6 pillars with clean icons, active state pill styles, and staff role filtering.

### Task 2: Executive Top Bar & Sidebar Redesign
- [ ] Redesign header with Disha PYQ brand emblem, breadcrumb navigation, live Supabase sync indicator, and quick "Return to Student App" button.
- [ ] Enhance collapsible sidebar with micro-badges, hover tooltips in collapsed mode, and touch-friendly mobile drawer.
- [ ] Add quick keyboard shortcut (`Cmd/Ctrl+K` or search) and admin sign-out flow.

### Task 3: Pillar 1 & 2 - Dashboard & Academic Hub (Remove Duplicates)
- [ ] In Dashboard: provide clean executive KPI cards (Questions, Students, Tests, Accuracy) and streamlined subtab switcher (Overview, Analytics, Heatmap, Quick Grid).
- [ ] In Academic Hub:
  - Eliminate duplicate 10-button header and 10-button card grid in Question Bank.
  - Create a **Unified Import Hub** tab grouping Excel/CSV, AI Import, HTML Parser, and Quick Paste.
  - Create a **Content QA & Health Station** tab grouping 90% Duplicate Control, Content Health Auditor, 2024-25 Fact Archiver, Recycle Bin, and Bulk Delete.
  - Consolidate Syllabus Tree and Review Queue into clean subtabs.

### Task 4: Pillar 3 & 4 - Tests, Battles, Editorial & Users
- [ ] In Tests & Battles: clean subtabs for Live Mock Tests, PYQ Paper Vault, Coaching Batches, Live Battle Telemetry, and Merit List PDF/Telegram generator.
- [ ] In Editorial & Community: unified editorial subtabs for Articles & News CMS, App Promotional Banners, Student Directory, Question Doubts Desk, Inquiries, and Push Broadcasts.

### Task 5: Pillar 5 & 6 - Disha AI Engine & Cloud/System Settings
- [ ] In Disha AI: clean view for Token Consumption/Analytics and API Key Rotation.
- [ ] In Cloud & System Settings: consolidate Supabase database explorer, health diagnostics, app feature toggles (Google AdMob / ads control), app config & maintenance mode, leaderboard manager, crash reports, disaster recovery/backups, and staff RBAC into clean organized tabs.

### Task 6: Unit Testing, Quality Verification & Production Build
- [ ] Write dedicated tests in `tests/admin-panel-redesign.test.tsx` verifying:
  - Backward compatible section mapping.
  - Clean rendering of all 6 pillars and subtabs.
  - Elimination of duplicate action buttons.
- [ ] Run `pnpm vitest run`, `pnpm tsc --noEmit`, and `pnpm build`.
- [ ] Bump version in `package.json` to `1.0.69`.
- [ ] Commit, push to all 3 remotes, compile and download APK v1.0.69.
