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
} from "lucide-react";
import { RevenueDashboardTab } from "./RevenueDashboardTab";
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
import { FinancialReportsTab } from "./FinancialReportsTab";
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

export type MonetizationTabId =
  | "overview"
  | "plans"
  | "subscriptions"
  | "orders"
  | "gateway"
  | "reconcile"
  | "refunds"
  | "coupons"
  | "referrals"
  | "abandoned"
  | "invoices"
  | "reports"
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
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig>(() =>
    getLocalPaymentGatewayConfig()
  );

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
    const data = await fetchMonetizationOrders("all", "", 200);
    setOrders(data);
    setIsLoadingOrders(false);
  }, []);

  const loadSubscriptions = useCallback(async () => {
    setIsLoadingSubs(true);
    const data = await fetchSubscriptions("all", "", 100);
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

  // Initial Boot
  useEffect(() => {
    loadAnalytics();
    loadOrders();
    fetchPremiumConfigFromCloud().then((res) => {
      if (res?.plans) setPlans(res.plans);
    });
    fetchPaymentGatewayConfigFromCloud().then((res) => {
      if (res) setGatewayConfig(res);
    });
  }, [loadAnalytics, loadOrders]);

  // Lazy load tab data on active tab switch
  useEffect(() => {
    if (activeTab === "subscriptions") loadSubscriptions();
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

  const navItems = [
    { id: "overview", label: "Dashboard", icon: TrendingUp },
    { id: "plans", label: "Plans & Pricing", icon: Crown },
    { id: "subscriptions", label: "Subscriptions", icon: Users },
    { id: "orders", label: "Orders Ledger", icon: CreditCard },
    { id: "gateway", label: "Cashfree Gateway", icon: Zap },
    { id: "reconcile", label: "Reconciliation", icon: RotateCcw },
    { id: "refunds", label: "Refunds Desk", icon: ArrowDownLeft },
    { id: "coupons", label: "Promo Coupons", icon: Tag },
    { id: "referrals", label: "Referrals", icon: Gift },
    { id: "abandoned", label: "Abandoned Carts", icon: TrendingDown },
    { id: "invoices", label: "Invoices", icon: FileText },
    { id: "reports", label: "Financial Reports", icon: FileSpreadsheet },
    { id: "audit", label: "Security Audit", icon: ShieldCheck },
  ] as const;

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

      {/* Navigation Sub-Tab Bar (Horizontal Scrollable) */}
      <div className="p-1.5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs overflow-x-auto no-scrollbar flex items-center gap-1">
        {navItems.map((item) => {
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

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <RevenueDashboardTab
          analytics={analytics}
          isLoading={isLoadingAnalytics}
          onRefresh={loadAnalytics}
          onNavigateTab={(tab) => setActiveTab(tab as MonetizationTabId)}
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

      {activeTab === "gateway" && (
        <GatewayManagementTab
          gatewayConfig={gatewayConfig}
          onConfigUpdated={setGatewayConfig}
          adminEmail={adminEmail}
          showToast={showToast}
        />
      )}

      {activeTab === "reconcile" && (
        <ReconciliationTab
          showToast={showToast}
          onRefreshOrders={loadOrders}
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

      {activeTab === "referrals" && (
        <ReferralManagementTab
          referrals={referrals}
          isLoading={isLoadingReferrals}
          onRefresh={loadReferrals}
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

      {activeTab === "invoices" && (
        <InvoiceManagementTab
          invoices={invoices}
          isLoading={isLoadingInvoices}
          onRefresh={loadInvoices}
          showToast={showToast}
        />
      )}

      {activeTab === "reports" && (
        <FinancialReportsTab
          orders={orders}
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
