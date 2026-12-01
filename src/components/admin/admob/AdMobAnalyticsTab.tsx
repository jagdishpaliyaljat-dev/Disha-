import React, { useState, useEffect, useRef } from 'react';
import {
  TrendingUp,
  DollarSign,
  Eye,
  MousePointer,
  Percent,
  Download,
  Calendar,
  AlertCircle,
  RefreshCw,
  Upload,
  CloudDownload,
} from 'lucide-react';
import {
  AdMobAnalyticsSummary,
  fetchAdMobAnalytics,
} from '../../../utils/admobService';
import {
  syncOfficialAdMobReport,
  importAdMobCsvReport,
} from '../../../services/payment/adOptimizationService';
import { triggerHaptic } from '../../../utils/audioFeedback';
import { triggerAdminToast } from '../../../utils/adminToast';

export const AdMobAnalyticsTab: React.FC = () => {
  const [periodDays, setPeriodDays] = useState<number>(7);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingApi, setSyncingApi] = useState<boolean>(false);
  const [data, setData] = useState<AdMobAnalyticsSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async (days: number) => {
    setLoading(true);
    try {
      const res = await fetchAdMobAnalytics(days);
      setData(res);
    } catch {
      // Handled in service
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(periodDays);
  }, [periodDays]);

  const handleApiSync = async () => {
    triggerHaptic('medium');
    setSyncingApi(true);
    const res = await syncOfficialAdMobReport(periodDays);
    setSyncingApi(false);
    if (res.success) {
      triggerAdminToast(`AdMob API से ${res.importedCount || 0} रिकॉर्ड सिंक किए गए!`, 'success');
      loadData(periodDays);
    } else {
      triggerAdminToast(res.error || 'AdMob API क्रेडेंशियल सेट नहीं हैं। CSV इम्पोर्ट का उपयोग करें।', 'warning');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        triggerAdminToast('अमान्य CSV फ़ाइल', 'error');
        return;
      }
      const headers = lines[0].split(',').map((h) => h.replace(/"/g, '').trim().toLowerCase());
      const dateIdx = headers.findIndex((h) => h.includes('date'));
      const fmtIdx = headers.findIndex((h) => h.includes('format'));
      const unitIdx = headers.findIndex((h) => h.includes('unit'));
      const impIdx = headers.findIndex((h) => h.includes('impression'));
      const clkIdx = headers.findIndex((h) => h.includes('click'));
      const revIdx = headers.findIndex((h) => h.includes('earning') || h.includes('revenue'));
      const matchIdx = headers.findIndex((h) => h.includes('match'));
      const showIdx = headers.findIndex((h) => h.includes('show'));

      const parsedRows = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.replace(/"/g, '').trim());
        const rawDate = dateIdx >= 0 ? cols[dateIdx] : '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) continue;
        parsedRows.push({
          metricDate: rawDate,
          adFormat: fmtIdx >= 0 ? cols[fmtIdx] : 'banner',
          adUnitId: unitIdx >= 0 ? cols[unitIdx] : 'default',
          impressions: impIdx >= 0 ? Number(cols[impIdx]) || 0 : 0,
          clicks: clkIdx >= 0 ? Number(cols[clkIdx]) || 0 : 0,
          estimatedRevenueUsd: revIdx >= 0 ? Number(cols[revIdx].replace(/[^\d.]/g, '')) || 0 : 0,
          matchRate: matchIdx >= 0 ? Number(cols[matchIdx].replace(/%/g, '')) || 0 : 0,
          showRate: showIdx >= 0 ? Number(cols[showIdx].replace(/%/g, '')) || 0 : 0,
        });
      }

      if (parsedRows.length === 0) {
        triggerAdminToast('CSV में कोई वैध YYYY-MM-DD डेटा पंक्ति नहीं मिली', 'warning');
        return;
      }

      const res = await importAdMobCsvReport(parsedRows);
      if (res.success) {
        triggerAdminToast(`${res.importedCount} वास्तविक AdMob रिपोर्ट पंक्तियां सेव की गईं!`, 'success');
        loadData(periodDays);
      } else {
        triggerAdminToast(res.error || 'CSV इम्पोर्ट विफल रहा', 'error');
      }
    } catch (err: any) {
      triggerAdminToast(err?.message || 'CSV पढ़ने में त्रुटि', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportCsv = () => {
    triggerHaptic('medium');
    if (!data) return;

    const headers = [
      'Date / Format',
      'Impressions',
      'Clicks',
      'CTR (%)',
      'Estimated Revenue (INR)',
      'Estimated Revenue (USD)',
      'eCPM (INR)',
    ];

    const rows: string[][] = [];

    // Daily rows
    data.dailyTrend.forEach((d) => {
      const ctr = d.impressions > 0 ? ((d.clicks / d.impressions) * 100).toFixed(2) : '0';
      const ecpm = d.impressions > 0 ? ((d.revenueInr / d.impressions) * 1000).toFixed(2) : '0';
      rows.push([
        d.date,
        String(d.impressions),
        String(d.clicks),
        `${ctr}%`,
        `₹${d.revenueInr.toFixed(2)}`,
        `$${(d.revenueInr / 86).toFixed(2)}`,
        `₹${ecpm}`,
      ]);
    });

    const csvContent =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `disha_admob_analytics_${periodDays}d_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    triggerAdminToast('AdMob Analytics CSV report downloaded', 'success');
  };

  return (
    <div className="space-y-6">
      {/* 1. TOP STATUTORY DISCLAIMER */}
      <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/20 text-amber-900 dark:text-amber-200">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <h4 className="text-xs font-black">
              महत्वपूर्ण सूचना: अनुमानित राजस्व बनाम अंतिम बैंक निपटान (Estimated vs Finalized Revenue)
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
              यहाँ प्रदर्शित आंकड़े Google AdMob द्वारा प्रदान किए गए दैनिक अनुमानित (Estimated) आंकड़े हैं। Google AdSense द्वारा अमान्य ट्रैफ़िक (Invalid Activity) डिडक्ट करने के पश्चात प्रत्येक महीने की 21 से 26 तारीख के मध्य अंतिम भुगतान (Finalized Settlement) बैंक खाते में स्थानांतरित किया जाता है।
            </p>
          </div>
        </div>
      </div>

      {/* 2. FILTER & EXPORT BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#7045D8]" />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">समय सीमा:</span>
          <div className="flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                onClick={() => {
                  triggerHaptic('light');
                  setPeriodDays(d);
                }}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  periodDays === d
                    ? 'bg-white dark:bg-[#251D4A] text-[#7045D8] dark:text-[#A78BFA] shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {d} दिन
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvUpload}
            className="hidden"
          />
          <button
            onClick={handleApiSync}
            disabled={syncingApi || loading}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <CloudDownload className={`w-3.5 h-3.5 ${syncingApi ? 'animate-pulse' : ''}`} />
            {syncingApi ? 'API सिंक...' : 'Sync AdMob API'}
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Console CSV
          </button>
          <button
            onClick={() => loadData(periodDays)}
            disabled={loading}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer"
            title="Refresh Analytics"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleExportCsv}
            disabled={!data || loading || data.totalImpressions === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#7045D8] hover:bg-[#5E35C5] disabled:opacity-50 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV एक्सपोर्ट
          </button>
        </div>
      </div>

      {/* ZERO-FAKE-DATA INFO BANNER WHEN NO REPORT IS SYNCED YET */}
      {!loading && data && data.totalImpressions === 0 && (
        <div className="p-5 rounded-3xl bg-blue-500/5 border border-blue-500/20 text-center space-y-1.5">
          <h4 className="text-xs font-black text-blue-900 dark:text-blue-200">
            कोई वास्तविक AdMob रिपोर्टिंग डेटा सिंक नहीं किया गया है (0 Fabricated Metrics)
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
            इस अवधि में अभी कोई रिकॉर्ड उपलब्ध नहीं है। वास्तविक कमाई और इंप्रेशन देखने हेतु <strong>Sync AdMob API</strong> चलाएँ या Google AdMob Console से डाउनलोड की गई CSV फ़ाइल <strong>Import Console CSV</strong> के ज़रिए अपलोड करें।
          </p>
        </div>
      )}

      {/* 3. KEY METRICS TILES */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Estimated Revenue */}
        <div className="p-4 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>कुल अनुमानित कमाई</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            ₹{data?.totalEstimatedRevenueInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0.00'}
          </div>
          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
            ${data?.totalEstimatedRevenueUsd.toFixed(2) || '0.00'} USD (@ ₹86/$)
          </div>
        </div>

        {/* Total Impressions */}
        <div className="p-4 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>कुल इंप्रेशन (Impressions)</span>
            <Eye className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {data?.totalImpressions.toLocaleString('en-IN') || '0'}
          </div>
          <div className="text-[10px] text-slate-400 font-medium">
            {periodDays} दिनों में प्रदर्शित विज्ञापन
          </div>
        </div>

        {/* Clicks & CTR */}
        <div className="p-4 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>क्लिक्स व CTR</span>
            <MousePointer className="w-4 h-4 text-purple-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {data?.totalClicks.toLocaleString('en-IN') || '0'}
          </div>
          <div className="text-[10px] text-purple-600 dark:text-purple-400 font-bold">
            CTR: {data?.overallCtr.toFixed(2) || '0.00'}%
          </div>
        </div>

        {/* eCPM & Match Rate */}
        <div className="p-4 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>औसत eCPM</span>
            <Percent className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            ₹{data?.avgEcpmInr.toFixed(2) || '0.00'}
          </div>
          <div className="text-[10px] text-slate-400 font-medium">
            Match Rate: {data?.avgMatchRate.toFixed(1) || '95'}%
          </div>
        </div>
      </div>

      {/* 4. FORMAT-WISE BREAKDOWN TABLE */}
      <div className="p-5 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-4">
        <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
          प्रारूप अनुसार राजस्व वितरण (Format Breakdown)
        </h4>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-400 uppercase">
                <th className="py-2.5 px-3">Ad Format</th>
                <th className="py-2.5 px-3 text-right">इंप्रेशन</th>
                <th className="py-2.5 px-3 text-right">क्लिक्स</th>
                <th className="py-2.5 px-3 text-right">eCPM (₹)</th>
                <th className="py-2.5 px-3 text-right">कमाई (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data &&
                Object.entries(data.formatBreakdown).map(([fmt, item]) => (
                  <tr key={fmt} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-3 font-bold text-slate-900 dark:text-white capitalize">
                      {fmt === 'appOpen' ? 'App Open' : fmt}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300 font-mono">
                      {item.impressions.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300 font-mono">
                      {item.clicks.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300 font-mono">
                      ₹{item.ecpmInr.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-black text-emerald-600 dark:text-emerald-400 font-mono">
                      ₹{item.revenueInr.toFixed(2)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. DAILY PERFORMANCE TIMELINE */}
      {data && data.dailyTrend.length > 0 && (
        <div className="p-5 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-4">
          <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
            दैनिक ट्रेंड (Daily Performance Trend)
          </h4>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-[10px] font-black text-slate-400 uppercase">
                  <th className="py-2 px-3">तारीख</th>
                  <th className="py-2 px-3 text-right">इंप्रेशन</th>
                  <th className="py-2 px-3 text-right">क्लिक्स</th>
                  <th className="py-2 px-3 text-right">CTR</th>
                  <th className="py-2 px-3 text-right">कमाई (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.dailyTrend.map((row, idx) => {
                  const ctr =
                    row.impressions > 0
                      ? ((row.clicks / row.impressions) * 100).toFixed(2)
                      : '0.00';
                  return (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-3 font-bold text-slate-700 dark:text-slate-300 font-mono">
                        {row.date}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-400">
                        {row.impressions.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-400">
                        {row.clicks}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-purple-600 dark:text-purple-400">
                        {ctr}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹{row.revenueInr.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
