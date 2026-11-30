# Complete Monetization Management System Implementation Plan

This implementation plan details the step-by-step development of the Monetization Management module for DISHA PYQ.

## Phase 1: Database Schema & Migration
Create `supabase/migrations/20261201_complete_monetization_management.sql`:
- Add `coupon_code`, `discount_amount`, `refund_status`, `refunded_amount`, `invoice_number` to `public.orders`.
- Create tables: `payment_refunds`, `coupons`, `coupon_usages`, `referrals`, `abandoned_checkouts`.
- Add performance indexes on `order_id`, `user_id`, `created_at`, `status`, `coupon_code`.
- Implement RLS policies for security and tenant isolation.
- Implement RPC functions: `validate_and_apply_coupon`, `initiate_order_refund`, `extend_user_subscription`, `cancel_user_subscription`, `record_abandoned_checkout`, `get_monetization_analytics`.

## Phase 2: Edge Function Upgrades
- Upgrade `supabase/functions/admin-manage-orders/index.ts` to support all actions:
  - `monetization_analytics`
  - `list_subscriptions`, `extend_subscription`, `cancel_subscription`
  - `list_refunds`, `initiate_refund`, `sync_refund_status`
  - `batch_reconcile`
  - `list_coupons`, `create_coupon`, `update_coupon`, `delete_coupon`
  - `list_referrals`, `update_referral_reward`, `referral_stats`
  - `list_abandoned_checkouts`, `send_recovery_alert`
  - `list_invoices`
- Upgrade `supabase/functions/create-cashfree-order/index.ts` to support server-side coupon validation and discount calculation.
- Upgrade `supabase/functions/cashfree-webhook/index.ts` to handle refund events and payment failure webhooks.

## Phase 3: Frontend Data Layer & Types
- Create `src/types/monetization.ts`
- Create `src/services/payment/monetizationService.ts`
- Create `src/services/payment/couponService.ts`
- Create `src/services/payment/invoiceService.ts`
- Create `src/services/payment/reportExportService.ts`

## Phase 4: Admin UI Components
Create `src/components/admin/monetization/`:
- `MonetizationHub.tsx` (hub with navigation bar)
- `RevenueDashboardTab.tsx` (KPIs, charts, revenue analytics)
- `PlanManagementTab.tsx` (plan CRUD modal, pricing, discounts, scheduling)
- `SubscriptionManagementTab.tsx` (lifecycle, extend, cancel, revoke, history)
- `OrderManagementTab.tsx` (orders ledger, search, UPI verification, transaction drawer)
- `GatewayManagementTab.tsx` (Cashfree toggle, environment, test connection, webhook copy, AutoPay)
- `ReconciliationTab.tsx` (automated recovery, batch reconciliation)
- `RefundManagementTab.tsx` (refunds table, refund initiation modal, Cashfree sync)
- `CouponManagementTab.tsx` (coupon CRUD, discount stats)
- `ReferralManagementTab.tsx` (referral program, leaderboard, reward payout)
- `AbandonedCheckoutTab.tsx` (funnel analytics, drop-off tracker, recovery notification)
- `InvoiceManagementTab.tsx` (invoice ledger, printable HTML/PDF receipt)
- `FinancialReportsTab.tsx` (CSV financial reports generator)
- `MonetizationAuditTab.tsx` (payment audit log viewer)

## Phase 5: Student App Paywall Integration
- Update `src/components/payment/PremiumUpgradeModal.tsx`:
  - Add coupon input & apply button with real-time discount calculation
  - Add abandoned checkout tracking when modal opens and closes without completing payment
  - Show discount breakdown and final price

## Phase 6: Admin Tab Integration & Testing
- Mount `MonetizationHub` inside `src/components/AdminTab.tsx` under `revenue` pillar.
- Build Vitest test suite `tests/monetization-system.test.ts`.
- Run full Vite production build (`pnpm run build`).
- Verify all requirements and update `STATE.md`.
