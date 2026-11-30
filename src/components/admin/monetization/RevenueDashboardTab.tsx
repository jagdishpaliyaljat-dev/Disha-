import React from "react";
import {
  TrendingUp,
  Wallet,
  CreditCard,
  RotateCcw,
  Users,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { MonetizationAnalytics } from "../../../types/monetization";

interface RevenueDashboardTabProps {
  analytics: MonetizationAnalytics | null;
  isLoading: boolean;
  onRefresh: () => void;
  onNavigateTab: (tab: string) => void;
}

export const RevenueDashboardTab: React.FC<RevenueDashboardTabProps> = ({
  analytics,
  isLoading,
  onRefresh,
  onNavigateTab,
}) => {
  if (isLoading && !analytics) {
    return (
      <div className="p-8 text-center bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E]">
        <RefreshCw className="w-8 h-8 animate-spin mx-auto text-[#7045D8] mb-3" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Loading Real-Time Financial Analytics...
        </p>
      </div>
    );
  }

  const gross = analytics?.grossRevenue || 0;
  const net = analytics?.netRevenue || 0;
  const refunded = analytics?.totalRefundedAmount || 0;
  const today = analytics?.revenueToday || 0;
  const mrr = analytics?.mrr || 0;
  const arr = analytics?.arr || 0;
  const aov = analytics?.aov || 0;
  const paidOrders = analytics?.paidOrders || 0;
  const pendingOrders = analytics?.pendingOrders || 0;
  const activeSubs = analytics?.activeSubscriptions || 0;
  const abandoned = analytics?.abandonedCheckouts || 0;
  const convRate = analytics?.conversionRate || 0;

  const planBreakdown = analytics?.planBreakdown || {};
  const methodBreakdown = analytics?.methodBreakdown || {};
  const dailyTrend = analytics?.dailyTrend || [];

  const maxGross = Math.max(...dailyTrend.map((d) => d.gross), 100);

  return (
    <div className="space-y-6">
      {/* Top Header & Quick Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-purple-900/10 via-indigo-900/10 to-transparent p-5 rounded-2xl border border-[#7045D8]/20">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Financial Command Center
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time Supabase verified ledger metrics. Zero simulated data.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1B1536] hover:bg-slate-50 dark:hover:bg-[#251C48] border border-slate-200 dark:border-[#31275E] rounded-xl transition-all cursor-pointer shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-[#7045D8]" : ""}`} />
            Refresh Analytics
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Gross Revenue */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Gross Revenue</span>
            <span className="p-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 rounded-lg">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            ₹{gross.toLocaleString("en-IN")}
          </div>
          <div className="flex items-center gap-1.5 mt-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>₹{today.toLocaleString("en-IN")} today</span>
          </div>
        </div>

        {/* Net Revenue */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Net Revenue</span>
            <span className="p-1.5 bg-purple-50 dark:bg-purple-950/40 text-[#7045D8] rounded-lg">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            ₹{net.toLocaleString("en-IN")}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            After ₹{refunded.toLocaleString("en-IN")} refunds
          </div>
        </div>

        {/* MRR & ARR */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Monthly Run Rate (MRR)</span>
            <span className="p-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 rounded-lg">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            ₹{mrr.toLocaleString("en-IN")}
          </div>
          <div className="mt-2 text-[11px] text-blue-600 dark:text-blue-400 font-medium">
            Est. ARR: ₹{arr.toLocaleString("en-IN")}
          </div>
        </div>

        {/* Active VIP Subscriptions */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Active VIP Passes</span>
            <span className="p-1.5 bg-amber-50 dark:bg-amber-950/40 text-amber-600 rounded-lg">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {activeSubs}
          </div>
          <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Conv: {convRate}%</span>
            <span>•</span>
            <span className="text-rose-500 font-medium">{abandoned} abandoned</span>
          </div>
        </div>
      </div>

      {/* Secondary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-[#16102D] rounded-2xl border border-slate-200/80 dark:border-[#2D2355]">
        <div className="text-center p-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">Average Order (AOV)</div>
          <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">₹{aov}</div>
        </div>
        <div className="text-center p-2 border-l border-slate-200 dark:border-[#31275E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Paid Transactions</div>
          <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{paidOrders}</div>
        </div>
        <div className="text-center p-2 border-l border-slate-200 dark:border-[#31275E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pending Orders</div>
          <div className="text-lg font-bold text-amber-500 mt-0.5">{pendingOrders}</div>
        </div>
        <div className="text-center p-2 border-l border-slate-200 dark:border-[#31275E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Refunds Processed</div>
          <div className="text-lg font-bold text-rose-500 mt-0.5">{analytics?.refundedOrders || 0}</div>
        </div>
      </div>

      {/* Daily Revenue Trend Chart */}
      <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">14-Day Revenue Trajectory</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Daily gross revenue settlements from Cashfree & UPI</p>
          </div>
          <div className="text-xs font-semibold text-[#7045D8] bg-[#7045D8]/10 px-2.5 py-1 rounded-full">
            Live Stream
          </div>
        </div>

        {dailyTrend.length > 0 ? (
          <div className="h-44 flex items-end gap-2 pt-6 pb-2 px-1">
            {dailyTrend.map((d, idx) => {
              const heightPct = Math.max(8, Math.round((d.gross / maxGross) * 100));
              const label = d.date.split("-").slice(1).join("/");
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded -mb-1 pointer-events-none whitespace-nowrap shadow-xs">
                    ₹{d.gross} ({d.orders})
                  </div>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className="w-full bg-gradient-to-t from-[#7045D8] to-[#9B72CF] hover:brightness-110 rounded-t-md transition-all cursor-pointer relative"
                  />
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate w-full text-center">
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="h-32 flex items-center justify-center text-xs text-slate-400">
            No transaction records in the last 14 days
          </div>
        )}
      </div>

      {/* Plan Share & Gateway Method Split */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Plan Breakdown */}
        <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Revenue by Plan</h3>
          <div className="space-y-3">
            {Object.keys(planBreakdown).length > 0 ? (
              Object.entries(planBreakdown).map(([pId, data]) => {
                const share = gross > 0 ? Math.round((data.revenue / gross) * 100) : 0;
                return (
                  <div key={pId} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-700 dark:text-slate-200 capitalize">
                        {pId.replace(/_/g, " ")}
                      </span>
                      <span className="text-slate-900 dark:text-white font-bold">
                        ₹{data.revenue.toLocaleString("en-IN")} ({data.count} sold • {share}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-[#251C48] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${share}%` }}
                        className="h-full bg-[#7045D8] rounded-full transition-all"
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">No plan sales recorded yet.</p>
            )}
          </div>
        </div>

        {/* Payment Method Split */}
        <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Payment Methods</h3>
          <div className="space-y-3">
            {Object.keys(methodBreakdown).length > 0 ? (
              Object.entries(methodBreakdown).map(([method, data]) => {
                const share = gross > 0 ? Math.round((data.revenue / gross) * 100) : 0;
                return (
                  <div key={method} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-700 dark:text-slate-200 uppercase">{method}</span>
                      <span className="text-slate-900 dark:text-white font-bold">
                        ₹{data.revenue.toLocaleString("en-IN")} ({data.count} txns • {share}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-[#251C48] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${share}%` }}
                        className="h-full bg-emerald-500 rounded-full transition-all"
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">No payment methods recorded yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
