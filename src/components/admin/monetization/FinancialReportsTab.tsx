import React, { useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Calendar,
  Filter,
  CheckCircle2,
  FileText,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { OrderRecord } from "../../../types/monetization";
import {
  exportFinancialLedgerCsv,
  exportTaxSummaryCsv,
} from "../../../services/payment/reportExportService";

interface FinancialReportsTabProps {
  orders: OrderRecord[];
  showToast: (msg: string, type?: "success" | "error") => void;
}

export const FinancialReportsTab: React.FC<FinancialReportsTabProps> = ({
  orders,
  showToast,
}) => {
  const [timeframe, setTimeframe] = useState<"all" | "30d" | "7d">("all");

  const filteredOrders = orders.filter((o) => {
    if (timeframe === "all") return true;
    const now = Date.now();
    const created = new Date(o.created_at).getTime();
    if (timeframe === "30d") return now - created <= 30 * 24 * 60 * 60 * 1000;
    if (timeframe === "7d") return now - created <= 7 * 24 * 60 * 60 * 1000;
    return true;
  });

  const paidCount = filteredOrders.filter((o) => o.status === "PAID").length;
  const grossSum = filteredOrders
    .filter((o) => o.status === "PAID")
    .reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const refundSum = filteredOrders.reduce((sum, o) => sum + (Number(o.refunded_amount) || 0), 0);

  const handleDownloadLedger = () => {
    exportFinancialLedgerCsv(filteredOrders);
    showToast("फाइनेंशियल लेजर CSV डाउनलोड शुरू हो गया!");
  };

  const handleDownloadTax = () => {
    exportTaxSummaryCsv(filteredOrders);
    showToast("GST / Tax रिपोर्ट डाउनलोड शुरू हो गया!");
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="p-5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
          Financial Accounting & Downloadable Reports
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Generate audit-compliant CSV reports for accounting, GST filings, and revenue verification.
        </p>

        {/* Timeframe Filter */}
        <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-[#2D2355]">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            Timeframe:
          </span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#130E26] rounded-xl">
            {(["all", "30d", "7d"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTimeframe(t)}
                className={`px-3 py-1 rounded-lg text-xs font-bold uppercase transition-all cursor-pointer ${
                  timeframe === t
                    ? "bg-white dark:bg-[#1B1536] text-[#7045D8] shadow-xs"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {t === "all" ? "All Time" : t === "30d" ? "Last 30 Days" : "Last 7 Days"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scope Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="text-xs text-slate-400 font-semibold">Orders in Report Scope</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {filteredOrders.length} <span className="text-xs text-emerald-600 font-bold">({paidCount} paid)</span>
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="text-xs text-slate-400 font-semibold">Gross Revenue in Scope</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            ₹{grossSum.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs">
          <div className="text-xs text-slate-400 font-semibold">Refunds Adjusted</div>
          <div className="text-2xl font-black text-rose-500 mt-1">
            ₹{refundSum.toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {/* Export Options Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Ledger */}
        <div className="p-6 bg-white dark:bg-[#1B1536] rounded-3xl border border-slate-200 dark:border-[#31275E] shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <span className="p-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 rounded-xl">
                <FileSpreadsheet className="w-5 h-5" />
              </span>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Complete Financial Ledger (CSV)
              </h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Contains all order IDs, student details, Cashfree payment IDs, UPI UTR numbers, discounts, net settlements, and refund statuses.
            </p>
          </div>
          <button
            onClick={handleDownloadLedger}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Complete Ledger (.csv)
          </button>
        </div>

        {/* GST / Tax Report */}
        <div className="p-6 bg-white dark:bg-[#1B1536] rounded-3xl border border-slate-200 dark:border-[#31275E] shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <span className="p-2 bg-purple-50 dark:bg-purple-950/40 text-[#7045D8] rounded-xl">
                <FileText className="w-5 h-5" />
              </span>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Tax & GST Accounting Report (CSV)
              </h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Itemized month-wise schedule of taxable sales, educational exemptions, refund deductions, and net taxable turnover.
            </p>
          </div>
          <button
            onClick={handleDownloadTax}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#7045D8] hover:bg-[#5E37BD] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Tax & GST Report (.csv)
          </button>
        </div>
      </div>
    </div>
  );
};
