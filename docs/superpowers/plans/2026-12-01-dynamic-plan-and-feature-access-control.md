# DISHA PYQ – Dynamic Plan & Feature Access Control System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete, production-grade Dynamic Free and Premium Plan Management System with a centralized Feature Permission Matrix and runtime enforcement across the DISHA PYQ Admin Panel and Student App.

**Architecture:** A unified hybrid architecture pairing Supabase Cloud database tables (`subscription_plans`, `feature_access`, `feature_usage`, `plan_audit_logs`, `subscription_audit_logs`) and atomic RPCs with client-side reactive state management (`planManagementService`, `featureAccessService`). Realtime pub-sub invalidation ensures admin changes immediately propagate to the student UI without application restarts or rebuilding, while runtime access gates protect student test attempts from interruption.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Supabase Backend"
        SP[subscription_plans table]
        FA[feature_access table]
        FU[feature_usage table]
        PAL[plan_audit_logs table]
        SAL[subscription_audit_logs table]
        RPC[check_feature_access & increment_usage RPCs]
    end

    subgraph "Admin Command Center (activePillar: revenue)"
        PO[Plan Overview & Cards]
        FPE[Free Plan Editor]
        PPE[Premium Tier Editor]
        FPM[Feature Permission Matrix]
        ULC[Usage Limit Configuration]
        SPA[Student Plan Assignment]
        SA[Subscription Analytics]
        PCH[Plan Change History]
        PSE[Preview Student Experience]
    end

    subgraph "Client Service Layer"
        PMS[planManagementService.ts]
        FAS[featureAccessService.ts]
        PCS[premiumConfigService.ts]
        RT[Supabase Realtime Channel]
    end

    subgraph "Student App Features"
        PYQ[PYQ Practice / Vault]
        MCQ[MCQ Practice / Sessions]
        TESTS[Topic / Chapter / Subject Tests]
        MOCK[Mock Tests & Test Series]
        FULL[Full-Length Tests]
        WRONG[Mistake Bank & Bookmarks]
        ANALYTICS[Performance Analytics & History]
        LEADER[Leaderboard & Merit Rank]
        AI[Disha AI Tutor & Battles]
        MODAL[PremiumUpgradeModal]
    end

    PO --> PMS
    FPE --> PMS
    PPE --> PMS
    FPM --> PMS
    ULC --> PMS
    SPA --> PMS
    SA --> PMS
    PCH --> PMS

    PMS --> SP
    PMS --> FA
    PMS --> PAL
    PMS --> SAL
    PMS --> RT

    RT --> FAS
    FAS --> RPC
    FAS --> FU

    FAS --> PYQ
    FAS --> MCQ
    FAS --> TESTS
    FAS --> MOCK
    FAS --> FULL
    FAS --> WRONG
    FAS --> ANALYTICS
    FAS --> LEADER
    FAS --> AI
    FAS --> MODAL
```

**Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS, Supabase (PostgreSQL, RLS, RPC, Realtime), Lucide React, Vitest.

**Spec:** User request for DISHA PYQ Dynamic Plan & Feature Access Control System.

## Global Constraints
- Environment: Termux on Android, no root/sudo. Use `$TMPDIR` (/data/user/0/ai.antigem/files/usr/tmp).
- Node package manager: `pnpm`.
- Never expose Supabase service-role keys in frontend code.
- Always preserve existing Cashfree payment workflows and database tables (`orders`, `user_subscriptions`, `app_settings`).
- All plan and feature permission changes must take effect dynamically without requiring app rebuild or reload.
- Active student test sessions must never be abruptly locked or terminated mid-attempt.
- Every UI toggle and configuration setting must persist to Supabase backend and enforce actual student access.

## Review Focus
1. Backward compatibility: Existing `create-cashfree-order`, `verify-cashfree-order`, and `activate_user_subscription` must continue to work without regression.
2. Free Plan vs Premium Plan evaluation: Free users must be strictly throttled or gated according to admin rules, while active premium users must receive their configured entitlements.
3. Feature Matrix coverage: All 21 DISHA PYQ features must be accounted for with clear Hindi & English titles, lock messages, and limits.
4. Non-disruptive mid-test safety: If an admin modifies plan permissions while a student is actively taking a test, the active test session must complete normally.
5. Auditability: All pricing, plan creation, plan archive, feature permission edits, and manual subscription grants/revocations must write structured audit log records.

---

## Tasks

- [ ] **Task 1: Supabase Database Migration & Backend Functions**
  - [ ] Create `supabase/migrations/20261201_dynamic_plans_and_feature_matrix.sql`.
  - [ ] Add `subscription_plans` table supporting Free, Monthly, Quarterly, Half-Yearly, Yearly, Lifetime, and Custom tiers with RLS.
  - [ ] Expand `feature_access` table with `category`, `daily_limit`, `monthly_limit`, `upgrade_required`, `custom_lock_message`, and seed all 21 DISHA features.
  - [ ] Create `plan_audit_logs` table for tracking plan, pricing, and permission edits.
  - [ ] Add transactional RPC functions: `check_feature_access`, `increment_feature_usage`, `admin_save_subscription_plan`, `admin_archive_subscription_plan`, `admin_save_feature_matrix`, `admin_grant_user_subscription`, `admin_revoke_user_subscription`, `admin_extend_user_subscription`, and `admin_refund_user_subscription`.
  - [ ] Enable Supabase Realtime publication on `subscription_plans` and `feature_access`.

- [ ] **Task 2: Plan & Feature Access Models, Service Layer & Dynamic Sync**
  - [ ] Create `src/types/planManagement.ts` with TypeScript interfaces for plans, free plan config, feature matrix rules, audit logs, and analytics.
  - [ ] Create `src/services/payment/planManagementService.ts` for full CRUD, audit logging, student search, and Realtime synchronization.
  - [ ] Update `src/services/payment/featureAccessService.ts` to implement the dynamic matrix, free usage limits, active test protection, and event-based cache invalidation.
  - [ ] Update `src/services/payment/premiumConfigService.ts` to integrate seamlessly with the new plan service while preserving Cashfree defaults.

- [ ] **Task 3: Centralized Plan Management Admin Dashboard**
  - [ ] Create `src/components/admin/planManagement/PlanOverviewTab.tsx` with plan grid cards, status filters, reordering, duplicate, archive, and stats.
  - [ ] Create `src/components/admin/planManagement/PlanEditorModal.tsx` for creating/editing any plan tier (pricing, duration, benefits, discount, flags).
  - [ ] Create `src/components/admin/planManagement/FreePlanEditorTab.tsx` for dedicated Free Plan limits (questions, mock tests, bookmarks, test history).
  - [ ] Create `src/components/admin/planManagement/FeaturePermissionMatrixTab.tsx` with the centralized permission matrix for all 21 features.
  - [ ] Create `src/components/admin/planManagement/UsageLimitConfigTab.tsx` for rate limits and burst protection.
  - [ ] Create `src/components/admin/planManagement/StudentPlanAssignmentTab.tsx` for student search, audited manual grant, extend, revoke, refund.
  - [ ] Create `src/components/admin/planManagement/SubscriptionAnalyticsTab.tsx` for revenue, subscriber counts, and order reconciliation.
  - [ ] Create `src/components/admin/planManagement/PlanChangeHistoryTab.tsx` for viewing audit logs of all changes.
  - [ ] Create `src/components/admin/planManagement/PreviewStudentExperienceTab.tsx` for simulating the app as Free vs Premium student.
  - [ ] Create `src/components/admin/planManagement/PlanManagementDashboard.tsx` assembling all tabs with an elegant, responsive navigation bar.
  - [ ] Mount `PlanManagementDashboard` inside `src/components/AdminTab.tsx` under `activePillar === "revenue"`.

- [ ] **Task 4: Student App Runtime Enforcement & Non-Disruptive Test Protection**
  - [ ] Update `src/components/payment/PremiumUpgradeModal.tsx` to dynamically fetch and display active plans, benefits, tags, and contextual lock reasons.
  - [ ] Enforce gating & usage tracking across:
    - `src/components/PYQVaultTab.tsx` (`pyq_practice`)
    - `src/components/TopicsTab.tsx` (`topic_tests`, `chapter_tests`, `subject_tests`)
    - `src/components/LiveTestsTab.tsx` (`mock_tests`, `state_merit_rank`)
    - `src/components/FullExamModal.tsx` (`full_length_tests`)
    - `src/components/WrongTab.tsx` (`mistake_bank`, `bookmarks`)
    - `src/components/AnalyticsTab.tsx` (`performance_analytics`, `revision_tracker`, `test_history`)
    - `src/components/WeeklyLeaderboard.tsx` (`leaderboard`)
  - [ ] Protect active test sessions in `src/components/MCQSessionModal.tsx` so in-flight attempts are never disrupted by mid-test configuration changes.

- [ ] **Task 5: End-to-End Test Suite & Verification**
  - [ ] Create `tests/dynamic-plan-and-feature-access.test.ts`.
  - [ ] Verify plan CRUD, Free Tier configuration, Premium Tiers, Feature Matrix evaluations, active session protection, subscription lifecycle, and audit logs.
  - [ ] Run `vitest run tests/dynamic-plan-and-feature-access.test.ts` and verify 100% pass rate.
  - [ ] Verify build with `pnpm build`.
