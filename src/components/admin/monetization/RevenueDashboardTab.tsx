import React, { useState } from "react";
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
  ArrowDownRight,
  ShieldCheck,
  RefreshCw,
  Calendar,
  Filter,
  BarChart3,
  Percent,
  Download,
  Zap,
} from "lucide-react";
import { OrderRecord } from "../../../types/monetization";
import {
  TimeframePreset,
  CustomDateRange,
  RevenueAnalytics,
} from "../../../types/monetizationIntelligence";
import {
  computeRevenueAnalytics,
  exportReportToCsv,
} from "../../../services/payment/monetizationIntelligenceService";

interface RevenueDashboardTabProps {
  orders: OrderRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onNavigateTab: (tab: string) => void;
  adminEmail?: string;
}

export const RevenueDashboardTab: React.FC<RevenueDashboardTabProps> = ({
  orders,
  isLoading,
  onRefresh,
  onNavigateTab,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframePreset>("30d");
  const [showCustomRange, setShowCustomRange] = useState(false);
  const [customRange, setCustomRange] = useState<CustomDateRange>({
    startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    endDate: new Date().toISOString().split("T")[0],
  });
  const [hoveredTrendDay, setHoveredTrendDay] = useState<{
    date: string;
    gross: number;
    net: number;
    orders: number;
    successful: number;
    failed: number;
  } | null>(null);

  // Compute live verified revenue analytics
  const analytics: RevenueAnalytics = computeRevenueAnalytics(
    orders,
    timeframe,
    timeframe === "custom" ? customRange : undefined
  );

  const gross = analytics.totalVerifiedRevenue;
  const net = analytics.netRevenue;
  const refunded = analytics.totalRefundedAmount;
  const today = analytics.revenueToday;
  const weekly = analytics.revenueWeekly;
  const monthly = analytics.revenueMonthly;
  const annual = analytics.revenueAnnual;
  const pendingSettlements = analytics.pendingSettlements;
  const successful = analytics.successfulTransactions;
  const failed = analytics.failedTransactions;
  const pending = analytics.pendingTransactions;
  const totalTx = analytics.totalTransactions;
  const arpu = analytics.arpu;
  const growthPct = analytics.revenueGrowthPct;

  const planBreakdown = analytics.planBreakdown;
  const methodBreakdown = analytics.methodBreakdown;
  const dailyTrend = analytics.dailyTrend;

  const maxGross = Math.max(...dailyTrend.map((d) => d.gross), 100);
  const successRate = totalTx > 0 ? Math.round((successful / totalTx) * 1000) / 10 : 100;

  const timeframePresets: Array<{ id: TimeframePreset; label: string }> = [
    { id: "today", label: "Today" },
    { id: "7d", label: "Last 7 Days" },
    { id: "30d", label: "Last 30 Days" },
    { id: "90d", label: "Last 90 Days" },
    { id: "1y", label: "This Year (1Y)" },
    { id: "all", label: "All Time" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header & Global Timeframe Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-gradient-to-r from-purple-900/10 via-indigo-900/10 to-transparent p-5 rounded-2xl border border-[#7045D8]/20">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Revenue Analytics & Intelligence Center
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verified Supabase financial ledger metrics. Real transactions only — zero mock data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe Presets */}
          <div className="flex items-center p-1 bg-white dark:bg-[#130E26] rounded-xl border border-slate-200 dark:border-[#31275E] shadow-xs">
            {timeframePresets.map((preset) => (
              <button
                key={preset.id}
                onClick={() => {
                  setTimeframe(preset.id);
                  setShowCustomRange(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  timeframe === preset.id && !showCustomRange
                    ? "bg-[#7045D8] text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              onClick={() => {
                setShowCustomRange(!showCustomRange);
                setTimeframe("custom");
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                timeframe === "custom" || showCustomRange
                  ? "bg-[#7045D8] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Custom</span>
            </button>
          </div>

          {/* Quick Refresh */}
          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1B1536] hover:bg-slate-50 dark:hover:bg-[#251C48] border border-slate-200 dark:border-[#31275E] rounded-xl transition-all cursor-pointer shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-[#7045D8]" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Custom Date Range Picker Accordion */}
      {showCustomRange && (
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-[#7045D8]/30 shadow-xs flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Start Date:</span>
            <input
              type="date"
              value={customRange.startDate}
              onChange={(e) => setCustomRange((prev) => ({ ...prev, startDate: e.target.value }))}
              className="px-3 py-1.5 bg-slate-50 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] rounded-xl text-xs font-bold text-slate-800 dark:text-white"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">End Date:</span>
            <input
              type="date"
              value={customRange.endDate}
              onChange={(e) => setCustomRange((prev) => ({ ...prev, endDate: e.target.value }))}
              className="px-3 py-1.5 bg-slate-50 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] rounded-xl text-xs font-bold text-slate-800 dark:text-white"
            />
          </div>
          <span className="text-xs text-slate-500">
            Filtering orders from {customRange.startDate} to {customRange.endDate}
          </span>
        </div>
      )}

      {/* KPI Cards Grid — Primary Financial Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Verified Gross Revenue */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Total Verified Revenue</span>
            <span className="p-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 rounded-lg">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            ₹{gross.toLocaleString("en-IN")}
          </div>
          <div className="flex items-center gap-1 mt-2 text-[11px] font-bold">
            {growthPct >= 0 ? (
              <span className="flex items-center text-emerald-600 dark:text-emerald-400">
                <ArrowUpRight className="w-3.5 h-3.5" />
                +{growthPct}% vs prior period
              </span>
            ) : (
              <span className="flex items-center text-rose-500">
                <ArrowDownRight className="w-3.5 h-3.5" />
                {growthPct}% vs prior period
              </span>
            )}
          </div>
        </div>

        {/* Net Revenue (After Refunds) */}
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

        {/* ARPU (Average Revenue Per User) */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>ARPU (Avg Revenue / User)</span>
            <span className="p-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 rounded-lg">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            ₹{arpu.toLocaleString("en-IN")}
          </div>
          <div className="mt-2 text-[11px] text-blue-600 dark:text-blue-400 font-medium">
            Across {successful} paying students
          </div>
        </div>

        {/* Transactions & Success Rate */}
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Transactions & Success</span>
            <span className="p-1.5 bg-amber-50 dark:bg-amber-950/40 text-amber-600 rounded-lg">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {successful}{" "}
            <span className="text-xs font-bold text-slate-400">/ {totalTx}</span>
          </div>
          <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="text-emerald-600 font-bold">{successRate}% success</span>
            <span>•</span>
            <span className="text-rose-500">{failed} failed</span>
          </div>
        </div>
      </div>

      {/* Secondary Financial Strip (Today, Weekly, Monthly, Annual, Pending Settlements) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-slate-50 dark:bg-[#16102D] rounded-2xl border border-slate-200/80 dark:border-[#2D2355]">
        <div className="text-center p-2 border-r border-slate-200/60 dark:border-[#2D2355] last:border-r-0">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Today's Revenue</div>
          <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            ₹{today.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="text-center p-2 border-r border-slate-200/60 dark:border-[#2D2355] last:border-r-0">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Last 7 Days</div>
          <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            ₹{weekly.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="text-center p-2 border-r border-slate-200/60 dark:border-[#2D2355] last:border-r-0">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Monthly (30D)</div>
          <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            ₹{monthly.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="text-center p-2 border-r border-slate-200/60 dark:border-[#2D2355] last:border-r-0">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Annual Run Rate</div>
          <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            ₹{annual.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="text-center p-2">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Pending Settlements</div>
          <div className="text-base font-extrabold text-amber-500 mt-0.5">
            ₹{pendingSettlements.toLocaleString("en-IN")} ({pending})
          </div>
        </div>
      </div>

      {/* Interactive Revenue Trend Visualizer */}
      <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#7045D8]" />
              Revenue & Order Inflow Timeline
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Daily verified collections (Gross vs Net) across selected timeframe
            </p>
          </div>
          {hoveredTrendDay && (
            <div className="px-3 py-1.5 bg-[#7045D8]/10 dark:bg-[#7045D8]/20 border border-[#7045D8]/30 rounded-xl text-xs font-bold text-[#7045D8] dark:text-[#a88bf8]">
              {hoveredTrendDay.date}: ₹{hoveredTrendDay.gross.toLocaleString("en-IN")} ({hoveredTrendDay.orders} orders)
            </div>
          )}
        </div>

        {dailyTrend.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No order transactions found for this timeframe.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="h-44 flex items-end gap-1.5 pt-4 border-b border-slate-100 dark:border-[#2D2355] pb-2 overflow-x-auto no-scrollbar">
              {dailyTrend.map((d) => {
                const heightPct = Math.max(4, Math.round((d.gross / maxGross) * 100));
                const isHovered = hoveredTrendDay?.date === d.date;
                return (
                  <div
                    key={d.date}
                    onMouseEnter={() => setHoveredTrendDay(d)}
                    onMouseLeave={() => setHoveredTrendDay(null)}
                    className="flex-1 min-w-[20px] flex flex-col items-center gap-1 group cursor-pointer relative"
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-md transition-all duration-200 ${
                        isHovered
                          ? "bg-[#7045D8] shadow-md shadow-[#7045D8]/40 scale-105"
                          : d.gross > 0
                          ? "bg-purple-500/80 hover:bg-[#7045D8]"
                          : "bg-slate-200 dark:bg-[#251C48]"
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium px-1">
              <span>{dailyTrend[0]?.date}</span>
              <span>Daily Timeline</span>
              <span>{dailyTrend[dailyTrend.length - 1]?.date}</span>
            </div>
          </div>
        )}
      </div>

      {/* Plan-wise & Payment Method Breakdown Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Plan-wise Breakdown */}
        <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#7045D8]" />
              Plan-wise Revenue Contribution
            </h3>
            <button
              onClick={() => onNavigateTab("plans")}
              className="text-xs font-bold text-[#7045D8] hover:underline cursor-pointer"
            >
              Manage Plans →
            </button>
          </div>

          <div className="space-y-3">
            {Object.keys(planBreakdown).length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">No plan breakdown data yet.</div>
            ) : (
              Object.values(planBreakdown).map((p) => (
                <div key={p.planId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700 dark:text-slate-200">{p.planName}</span>
                    <span className="text-slate-900 dark:text-white">
                      ₹{p.revenue.toLocaleString("en-IN")}{" "}
                      <span className="text-[11px] text-slate-400 font-semibold">({p.percentage}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-[#130E26] h-2 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, p.percentage)}%` }}
                      className="h-full bg-gradient-to-r from-[#7045D8] to-purple-400 rounded-full"
                    />
                  </div>
                  <div className="text-[10px] text-slate-400 flex justify-between">
                    <span>{p.count} purchases</span>
                    <span>Avg ₹{p.count > 0 ? (p.revenue / p.count).toFixed(0) : 0}/order</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Payment Gateway & Method Breakdown */}
        <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-500" />
              Payment Channels & Gateway Share
            </h3>
            <button
              onClick={() => onNavigateTab("gateway")}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Gateway Desk →
            </button>
          </div>

          <div className="space-y-3">
            {Object.keys(methodBreakdown).length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">No payment method logs yet.</div>
            ) : (
              Object.values(methodBreakdown).map((m) => (
                <div key={m.method} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700 dark:text-slate-200">{m.method}</span>
                    <span className="text-slate-900 dark:text-white">
                      ₹{m.revenue.toLocaleString("en-IN")}{" "}
                      <span className="text-[11px] text-slate-400 font-semibold">({m.percentage}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-[#130E26] h-2 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, m.percentage)}%` }}
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full"
                    />
                  </div>
                  <div className="text-[10px] text-slate-400 flex justify-between">
                    <span>{m.count} successful transactions</span>
                    <span>100% verified</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Intelligence Action Hub */}
      <div className="p-4 bg-slate-50 dark:bg-[#16102D] rounded-2xl border border-slate-200/80 dark:border-[#2D2355] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Enterprise Financial Compliance: All numbers computed from verified Supabase transactions.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => exportReportToCsv("SUMMARY", timeframe, orders)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#1B1536] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#251C48] border border-slate-200 dark:border-[#31275E] rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Financial Summary (CSV)</span>
          </button>
          <button
            onClick={() => onNavigateTab("conversions")}
            className="flex items-center gap-1 px-3 py-1.5 bg-[#7045D8] text-white hover:bg-[#6035C8] rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
          >
            <span>Conversion Analytics →</span>
          </button>
        </div>
      </div>
    </div>
  );
};
