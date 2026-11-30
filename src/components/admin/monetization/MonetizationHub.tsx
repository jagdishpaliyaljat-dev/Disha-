import React, { useState, useEffect, useCallback } from "react";
import {
  TrendingUp,
  Crown,
  Users,
  CreditCard,
  RotateCcw,
  Tag,
  Gift,
  TrendingDown,
  FileText,
  FileSpreadsheet,
  ShieldCheck,
  Settings,
  RefreshCw,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ArrowDownLeft,
  Compass,
  Layers,
  Bell,
  Clock,
  Megaphone,
} from "lucide-react";

// Tab Components
import { RevenueDashboardTab } from "./RevenueDashboardTab";
import { ConversionAnalyticsTab } from "./ConversionAnalyticsTab";
import { SubscriptionIntelligenceTab } from "./SubscriptionIntelligenceTab";
import { PlanPerformanceTab } from "./PlanPerformanceTab";
import { CashfreeIntelligenceTab } from "./CashfreeIntelligenceTab";
import { ExpiryRenewalManagementTab } from "./ExpiryRenewalManagementTab";
import { OfferCampaignIntelligenceTab } from "./OfferCampaignIntelligenceTab";
import { StudentMonetizationTab } from "./StudentMonetizationTab";
import { BusinessAlertsTab } from "./BusinessAlertsTab";
import { FinancialReportsTab } from "./FinancialReportsTab";
import { PlanManagementTab } from "./PlanManagementTab";
import { SubscriptionManagementTab } from "./SubscriptionManagementTab";
import { OrderManagementTab } from "./OrderManagementTab";
import { GatewayManagementTab } from "./GatewayManagementTab";
import { ReconciliationTab } from "./ReconciliationTab";
import { RefundManagementTab } from "./RefundManagementTab";
import { CouponManagementTab } from "./CouponManagementTab";
import { ReferralManagementTab } from "./ReferralManagementTab";
import { AbandonedCheckoutTab } from "./AbandonedCheckoutTab";
import { InvoiceManagementTab } from "./InvoiceManagementTab";
import { MonetizationAuditTab } from "./MonetizationAuditTab";

import {
  MonetizationAnalytics,
  SubscriptionRecord,
  OrderRecord,
  RefundRecord,
  CouponRecord,
  ReferralRecord,
  AbandonedCheckoutRecord,
  InvoiceRecord,
  PaymentAuditRecord,
} from "../../../types/monetization";
import {
  OfferCampaign,
  BusinessAlert,
} from "../../../types/monetizationIntelligence";
import {
  AdminPremiumPlan,
  PaymentGatewayConfig,
  fetchPremiumConfigFromCloud,
  fetchPaymentGatewayConfigFromCloud,
  getLocalPremiumPlans,
  getLocalPaymentGatewayConfig,
} from "../../../services/payment/premiumConfigService";
import {
  fetchMonetizationAnalytics,
  fetchMonetizationOrders,
  fetchSubscriptions,
  fetchRefunds,
  fetchCoupons,
  fetchReferrals,
  fetchAbandonedCheckouts,
  fetchInvoices,
  fetchPaymentAuditLogs,
} from "../../../services/payment/monetizationService";
import {
  fetchConsolidatedMonetizationIntelligence,
} from "../../../services/payment/monetizationIntelligenceService";

export type MonetizationTabId =
  | "overview"
  | "conversions"
  | "subscription-intel"
  | "plan-performance"
  | "cashfree-intel"
  | "alerts"
  | "expiry-renewals"
  | "student-insights"
  | "campaigns"
  | "orders"
  | "refunds"
  | "coupons"
  | "invoices"
  | "reports"
  | "reconcile"
  | "gateway"
  | "plans"
  | "subscriptions"
  | "referrals"
  | "abandoned"
  | "audit";

interface MonetizationHubProps {
  adminEmail?: string;
  initialTab?: MonetizationTabId;
}

export const MonetizationHub: React.FC<MonetizationHubProps> = ({
  adminEmail = "admin",
  initialTab = "overview",
}) => {
  const [activeTab, setActiveTab] = useState<MonetizationTabId>(initialTab);
  const [navCategory, setNavCategory] = useState<"analytics" | "operations" | "compliance">("analytics");

  // Core Data States
  const [analytics, setAnalytics] = useState<MonetizationAnalytics | null>(null);
  const [plans, setPlans] = useState<AdminPremiumPlan[]>(() => getLocalPremiumPlans());
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [abandoned, setAbandoned] = useState<AbandonedCheckoutRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<PaymentAuditRecord[]>([]);
  const [campaigns, setCampaigns] = useState<OfferCampaign[]>([]);
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig>(() =>
    getLocalPaymentPaymentGatewayConfig()
  );

  function getLocalPaymentPaymentGatewayConfig(): PaymentGatewayConfig {
    return getLocalPaymentGatewayConfig();
  }

  // Target order for immediate refund initiation
  const [targetOrderForRefund, setTargetOrderForRefund] = useState<OrderRecord | null>(null);

  // Loading States
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [isLoadingSubs, setIsLoadingSubs] = useState(false);
  const [isLoadingRefunds, setIsLoadingRefunds] = useState(false);
  const [isLoadingCoupons, setIsLoadingCoupons] = useState(false);
  const [isLoadingReferrals, setIsLoadingReferrals] = useState(false);
  const [isLoadingAbandoned, setIsLoadingAbandoned] = useState(false);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Toast State
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Load Primary Data
  const loadAnalytics = useCallback(async () => {
    setIsLoadingAnalytics(true);
    const data = await fetchMonetizationAnalytics();
    if (data) setAnalytics(data);
    setIsLoadingAnalytics(false);
  }, []);

  const loadOrders = useCallback(async () => {
    setIsLoadingOrders(true);
    const data = await fetchMonetizationOrders("all", "", 300);
    setOrders(data);
    setIsLoadingOrders(false);
  }, []);

  const loadSubscriptions = useCallback(async () => {
    setIsLoadingSubs(true);
    const data = await fetchSubscriptions("all", "", 200);
    setSubscriptions(data);
    setIsLoadingSubs(false);
  }, []);

  const loadRefunds = useCallback(async () => {
    setIsLoadingRefunds(true);
    const data = await fetchRefunds();
    setRefunds(data);
    setIsLoadingRefunds(false);
  }, []);

  const loadCoupons = useCallback(async () => {
    setIsLoadingCoupons(true);
    const data = await fetchCoupons();
    setCoupons(data);
    setIsLoadingCoupons(false);
  }, []);

  const loadReferrals = useCallback(async () => {
    setIsLoadingReferrals(true);
    const data = await fetchReferrals();
    setReferrals(data);
    setIsLoadingReferrals(false);
  }, []);

  const loadAbandoned = useCallback(async () => {
    setIsLoadingAbandoned(true);
    const data = await fetchAbandonedCheckouts();
    setAbandoned(data);
    setIsLoadingAbandoned(false);
  }, []);

  const loadInvoices = useCallback(async () => {
    setIsLoadingInvoices(true);
    const data = await fetchInvoices();
    setInvoices(data);
    setIsLoadingInvoices(false);
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setIsLoadingAudit(true);
    const data = await fetchPaymentAuditLogs({}, 100);
    setAuditLogs(data);
    setIsLoadingAudit(false);
  }, []);

  const loadConsolidatedIntel = useCallback(async () => {
    const intel = await fetchConsolidatedMonetizationIntelligence();
    if (intel?.campaigns) setCampaigns(intel.campaigns);
  }, []);

  // Initial Boot
  useEffect(() => {
    loadAnalytics();
    loadOrders();
    loadSubscriptions();
    loadCoupons();
    loadAbandoned();
    loadConsolidatedIntel();
    fetchPremiumConfigFromCloud().then((res) => {
      if (res?.plans) setPlans(res.plans);
    });
    fetchPaymentGatewayConfigFromCloud().then((res) => {
      if (res) setGatewayConfig(res);
    });
  }, [loadAnalytics, loadOrders, loadSubscriptions, loadCoupons, loadAbandoned, loadConsolidatedIntel]);

  // Lazy load tab data on active tab switch
  useEffect(() => {
    if (activeTab === "subscriptions" || activeTab === "subscription-intel" || activeTab === "expiry-renewals") {
      loadSubscriptions();
    }
    if (activeTab === "refunds") loadRefunds();
    if (activeTab === "coupons") loadCoupons();
    if (activeTab === "referrals") loadReferrals();
    if (activeTab === "abandoned") loadAbandoned();
    if (activeTab === "invoices") loadInvoices();
    if (activeTab === "audit") loadAuditLogs();
  }, [
    activeTab,
    loadSubscriptions,
    loadRefunds,
    loadCoupons,
    loadReferrals,
    loadAbandoned,
    loadInvoices,
    loadAuditLogs,
  ]);

  // Categorized Navigation Items
  const analyticsNav = [
    { id: "overview", label: "Revenue Analytics", icon: TrendingUp },
    { id: "conversions", label: "Conversion Funnel", icon: Compass },
    { id: "subscription-intel", label: "Subscription Intel", icon: Users },
    { id: "plan-performance", label: "Plan Matrix", icon: Layers },
    { id: "cashfree-intel", label: "Cashfree Command", icon: Zap },
    { id: "alerts", label: "Business Alerts", icon: Bell },
  ] as const;

  const operationsNav = [
    { id: "expiry-renewals", label: "Expiry & Renewals", icon: Clock },
    { id: "student-insights", label: "Student LTV Roster", icon: Users },
    { id: "campaigns", label: "Offers & Campaigns", icon: Megaphone },
    { id: "orders", label: "Orders Ledger", icon: CreditCard },
    { id: "refunds", label: "Refunds Desk", icon: ArrowDownLeft },
    { id: "coupons", label: "Coupons", icon: Tag },
    { id: "invoices", label: "Invoices & GST", icon: FileText },
    { id: "plans", label: "Plans & Pricing", icon: Crown },
    { id: "subscriptions", label: "VIP Subs List", icon: CheckCircle2 },
    { id: "abandoned", label: "Abandoned Carts", icon: TrendingDown },
    { id: "referrals", label: "Referrals", icon: Gift },
  ] as const;

  const complianceNav = [
    { id: "reports", label: "Financial Reports (CSV/Excel)", icon: FileSpreadsheet },
    { id: "reconcile", label: "Gateway Reconciliation", icon: RotateCcw },
    { id: "gateway", label: "Gateway Config", icon: Settings },
    { id: "audit", label: "Security & Audit Trail", icon: ShieldCheck },
  ] as const;

  const currentNavItems =
    navCategory === "analytics"
      ? analyticsNav
      : navCategory === "operations"
      ? operationsNav
      : complianceNav;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold animate-in fade-in slide-in-from-bottom-4 duration-200 ${
            toast.type === "success"
              ? "bg-emerald-600 text-white border-emerald-500 shadow-emerald-500/20"
              : "bg-rose-600 text-white border-rose-500 shadow-rose-500/20"
          }`}
        >
          {toast.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Pillar Switcher (Analytics / Operations / Compliance) */}
      <div className="flex items-center justify-between gap-3 p-1.5 bg-slate-100 dark:bg-[#130E26] rounded-2xl border border-slate-200/80 dark:border-[#2D2355]">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setNavCategory("analytics")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              navCategory === "analytics"
                ? "bg-white dark:bg-[#1B1536] text-[#7045D8] shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>1. Revenue & Intelligence</span>
          </button>

          <button
            onClick={() => setNavCategory("operations")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              navCategory === "operations"
                ? "bg-white dark:bg-[#1B1536] text-[#7045D8] shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>2. Operations & Growth</span>
          </button>

          <button
            onClick={() => setNavCategory("compliance")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              navCategory === "compliance"
                ? "bg-white dark:bg-[#1B1536] text-[#7045D8] shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>3. Reports & Audit</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 pr-2 text-[11px] text-slate-400 font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Super Admin Access</span>
        </div>
      </div>

      {/* Sub-Tab Navigation Bar */}
      <div className="p-1.5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs overflow-x-auto no-scrollbar flex items-center gap-1">
        {currentNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as MonetizationTabId)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                isActive
                  ? "bg-[#7045D8] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#251C48]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Revenue Analytics Dashboard */}
      {activeTab === "overview" && (
        <RevenueDashboardTab
          orders={orders}
          isLoading={isLoadingOrders}
          onRefresh={loadOrders}
          onNavigateTab={(tab) => {
            if (["conversions", "subscription-intel", "plan-performance", "cashfree-intel", "alerts"].includes(tab)) {
              setNavCategory("analytics");
            } else if (["expiry-renewals", "student-insights", "campaigns", "orders", "refunds", "coupons", "invoices", "plans"].includes(tab)) {
              setNavCategory("operations");
            } else {
              setNavCategory("compliance");
            }
            setActiveTab(tab as MonetizationTabId);
          }}
          adminEmail={adminEmail}
        />
      )}

      {/* 2. Free-to-Premium Conversion Analytics */}
      {activeTab === "conversions" && (
        <ConversionAnalyticsTab
          orders={orders}
          subscriptions={subscriptions}
          abandonedCheckouts={abandoned}
          onNavigateTab={(tab) => setActiveTab(tab as MonetizationTabId)}
          showToast={showToast}
        />
      )}

      {/* 3. Subscription Intelligence */}
      {activeTab === "subscription-intel" && (
        <SubscriptionIntelligenceTab
          subscriptions={subscriptions}
          orders={orders}
          onNavigateTab={(tab) => setActiveTab(tab as MonetizationTabId)}
          showToast={showToast}
        />
      )}

      {/* 4. Plan Performance Analytics */}
      {activeTab === "plan-performance" && (
        <PlanPerformanceTab
          orders={orders}
          subscriptions={subscriptions}
          onNavigateTab={(tab) => setActiveTab(tab as MonetizationTabId)}
          showToast={showToast}
        />
      )}

      {/* 5. Cashfree Payment Intelligence */}
      {activeTab === "cashfree-intel" && (
        <CashfreeIntelligenceTab
          orders={orders}
          abandonedCheckouts={abandoned}
          onRefreshOrders={loadOrders}
          onNavigateTab={(tab) => setActiveTab(tab as MonetizationTabId)}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {/* 10. Automated Business Alerts */}
      {activeTab === "alerts" && (
        <BusinessAlertsTab
          orders={orders}
          subscriptions={subscriptions}
          abandonedCheckouts={abandoned}
          onNavigateTab={(tab) => {
            if (["conversions", "subscription-intel", "plan-performance", "cashfree-intel", "overview"].includes(tab)) {
              setNavCategory("analytics");
            } else if (["expiry-renewals", "student-insights", "campaigns", "orders", "refunds", "coupons", "invoices", "plans"].includes(tab)) {
              setNavCategory("operations");
            } else {
              setNavCategory("compliance");
            }
            setActiveTab(tab as MonetizationTabId);
          }}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {/* 7. Expiry & Renewal Management */}
      {activeTab === "expiry-renewals" && (
        <ExpiryRenewalManagementTab
          subscriptions={subscriptions}
          onRefreshSubscriptions={loadSubscriptions}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {/* 9. Student Monetization Insights */}
      {activeTab === "student-insights" && (
        <StudentMonetizationTab
          subscriptions={subscriptions}
          orders={orders}
          onRefresh={() => {
            loadSubscriptions();
            loadOrders();
          }}
          showToast={showToast}
          adminEmail={adminEmail}
          onOpenRefundModal={(ord) => {
            setTargetOrderForRefund(ord);
            setNavCategory("operations");
            setActiveTab("refunds");
          }}
        />
      )}

      {/* 8. Offer & Campaign Intelligence */}
      {activeTab === "campaigns" && (
        <OfferCampaignIntelligenceTab
          campaigns={campaigns}
          coupons={coupons}
          onRefreshCampaigns={loadConsolidatedIntel}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {/* 6. Revenue & Conversion Reports */}
      {activeTab === "reports" && (
        <FinancialReportsTab
          orders={orders}
          refunds={refunds}
          subscriptions={subscriptions}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {/* Operational Modules */}
      {activeTab === "orders" && (
        <OrderManagementTab
          orders={orders}
          isLoading={isLoadingOrders}
          onRefresh={loadOrders}
          showToast={showToast}
          onOpenRefundModal={(ord) => {
            setTargetOrderForRefund(ord);
            setActiveTab("refunds");
          }}
        />
      )}

      {activeTab === "refunds" && (
        <RefundManagementTab
          refunds={refunds}
          orders={orders}
          isLoading={isLoadingRefunds}
          onRefresh={loadRefunds}
          showToast={showToast}
          targetOrderForRefund={targetOrderForRefund}
          onCloseTargetOrder={() => setTargetOrderForRefund(null)}
        />
      )}

      {activeTab === "coupons" && (
        <CouponManagementTab
          coupons={coupons}
          isLoading={isLoadingCoupons}
          onRefresh={loadCoupons}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {activeTab === "plans" && (
        <PlanManagementTab
          plans={plans}
          onPlansUpdated={setPlans}
          adminEmail={adminEmail}
          showToast={showToast}
        />
      )}

      {activeTab === "subscriptions" && (
        <SubscriptionManagementTab
          subscriptions={subscriptions}
          isLoading={isLoadingSubs}
          onRefresh={loadSubscriptions}
          showToast={showToast}
          adminEmail={adminEmail}
        />
      )}

      {activeTab === "invoices" && (
        <InvoiceManagementTab
          invoices={invoices}
          isLoading={isLoadingInvoices}
          onRefresh={loadInvoices}
          showToast={showToast}
        />
      )}

      {activeTab === "abandoned" && (
        <AbandonedCheckoutTab
          checkouts={abandoned}
          isLoading={isLoadingAbandoned}
          onRefresh={loadAbandoned}
          showToast={showToast}
        />
      )}

      {activeTab === "referrals" && (
        <ReferralManagementTab
          referrals={referrals}
          isLoading={isLoadingReferrals}
          onRefresh={loadReferrals}
          showToast={showToast}
        />
      )}

      {/* Compliance & Controls */}
      {activeTab === "reconcile" && (
        <ReconciliationTab
          showToast={showToast}
          onRefreshOrders={loadOrders}
        />
      )}

      {activeTab === "gateway" && (
        <GatewayManagementTab
          gatewayConfig={gatewayConfig}
          onConfigUpdated={setGatewayConfig}
          adminEmail={adminEmail}
          showToast={showToast}
        />
      )}

      {activeTab === "audit" && (
        <MonetizationAuditTab
          auditLogs={auditLogs}
          isLoading={isLoadingAudit}
          onRefresh={loadAuditLogs}
        />
      )}
    </div>
  );
};
