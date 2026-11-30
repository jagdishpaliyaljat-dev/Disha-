import React, { useState, useEffect } from "react";
import {
  Crown,
  Lock,
  Unlock,
  ShieldCheck,
  Save,
  RotateCcw,
  Sparkles,
  Trophy,
  HelpCircle,
  FileText,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Zap,
  TrendingUp,
  Download,
  Swords,
  Layers,
  Edit2,
  Plus,
  Trash2,
  Check,
  Eye,
  Loader2,
  CreditCard,
  QrCode,
  ClipboardList,
  XCircle,
  ExternalLink,
  RefreshCw,
  Power,
  Search,
  UserCheck,
  UserX,
  Wallet,
  CalendarDays,
  PlugZap,
  Copy,
} from "lucide-react";
import {
  AdminPremiumPlan,
  PaywallRules,
  PaymentGatewayConfig,
  MonetizationConfig,
  DEFAULT_PREMIUM_PLANS,
  DEFAULT_PAYWALL_RULES,
  DEFAULT_GATEWAY_CONFIG,
  DEFAULT_MONETIZATION_CONFIG,
  fetchPremiumConfigFromCloud,
  fetchMonetizationConfigFromCloud,
  saveMonetizationConfigToCloud,
  savePremiumPlansToCloud,
  savePaywallRulesToCloud,
  fetchGatewayConfigForAdmin,
  savePaymentGatewayConfigToCloud,
  getLocalPremiumPlans,
  getLocalPaywallRules,
  getLocalPaymentGatewayConfig,
  getLocalMonetizationConfig,
} from "../../services/payment/premiumConfigService";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import {
  StudentOrderRecord,
  OrderRevenueStats,
  AdminOrderFilter,
  fetchAdminOrders,
  fetchOrderStats,
  fetchAdminWebhookEvents,
  fetchAdminAuditLogs,
  reconcileAdminOrder,
  AdminWebhookEvent,
  AdminAuditLog,
  approveStudentOrder,
  rejectStudentOrder,
  testCashfreeConnection,
  grantVipAccess,
  revokeVipAccess,
} from "../../services/payment/upiPaymentService";
import { triggerHaptic, playClickSound } from "../../utils/audioFeedback";
import { ConfirmDialog } from "./ConfirmDialog";

interface AdminPremiumPlansSectionProps {
  adminEmail?: string;
  onOpenPreview?: () => void;
}

export const AdminPremiumPlansSection: React.FC<AdminPremiumPlansSectionProps> = ({
  adminEmail = "admin",
  onOpenPreview,
}) => {
  const [activeTab, setActiveTab] = useState<"paywall" | "plans" | "gateway" | "orders">("paywall");
  const [plans, setPlans] = useState<AdminPremiumPlan[]>(() => getLocalPremiumPlans());
  const [rules, setRules] = useState<PaywallRules>(() => getLocalPaywallRules());
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig>(() => getLocalPaymentGatewayConfig());
  const [monetization, setMonetization] = useState<MonetizationConfig>(() => getLocalMonetizationConfig());
  const [pendingOrders, setPendingOrders] = useState<StudentOrderRecord[]>([]);
  const [orderFilter, setOrderFilter] = useState<AdminOrderFilter>("pending");
  const [orderStats, setOrderStats] = useState<OrderRevenueStats | null>(null);
  const [orderSearch, setOrderSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTogglingVip, setIsTogglingVip] = useState(false);
  const [isTestingGateway, setIsTestingGateway] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [editingPlanIndex, setEditingPlanIndex] = useState<number | null>(null);
  const [newFeatureText, setNewFeatureText] = useState("");
  const [grantForm, setGrantForm] = useState({ identifier: "", planId: "monthly", days: 30 });
  const [isGrantingVip, setIsGrantingVip] = useState(false);
  const [webhookEvents, setWebhookEvents] = useState<AdminWebhookEvent[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [reconcileOrderId, setReconcileOrderId] = useState("");
  const [isReconciling, setIsReconciling] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
  }>({ isOpen: false, title: "", message: "", onConfirm: () => {} });
  const [paidSubjects, setPaidSubjects] = useState<{ id: string; name: string; isPremium: boolean }[]>([]);
  const [paidChapters, setPaidChapters] = useState<{ id: string; name: string; isPremium: boolean }[]>([]);
  const [paidTopics, setPaidTopics] = useState<{ id: string; name: string; isPremium: boolean }[]>([]);
  const [paidContentLoading, setPaidContentLoading] = useState(false);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Debounce order search to avoid re-filtering on every keystroke
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(orderSearch.trim().toLowerCase()), 250);
    return () => clearTimeout(t);
  }, [orderSearch]);

  // Load from Supabase on mount
  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    Promise.all([fetchPremiumConfigFromCloud(), fetchMonetizationConfigFromCloud()])
      .then(([res, mon]) => {
        if (mounted) {
          setPlans(res.plans);
          setRules(res.paywallRules);
          setMonetization(mon);
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Save Paywall Rules
  const handleSavePaywallRules = async () => {
    triggerHaptic("medium");
    playClickSound();
    setIsSaving(true);
    const res = await savePaywallRulesToCloud(rules, adminEmail);
    setIsSaving(false);
    if (res.success) {
      triggerHaptic("success");
      showToast("पेवॉल सेटिंग्स Supabase पर सफलतापूर्वक अपडेट हो गईं!", "success");
    } else {
      triggerHaptic("warning");
      showToast(`सेव करने में त्रुटि: ${res.error}`, "error");
    }
  };

  // Save Plans & Pricing
  const handleSavePlans = async () => {
    triggerHaptic("medium");
    playClickSound();
    setIsSaving(true);
    const res = await savePremiumPlansToCloud(plans, adminEmail);
    setIsSaving(false);
    if (res.success) {
      triggerHaptic("success");
      showToast("प्रीमियम प्लान्स और कीमतें Supabase पर अपडेट हो गईं!", "success");
    } else {
      triggerHaptic("warning");
      showToast(`सेव करने में त्रुटि: ${res.error}`, "error");
    }
  };

  // Load gateway config, orders (filtered) and revenue stats
  const loadGatewayAndOrders = async () => {
    try {
      const [gw, ords, stats, events, logs] = await Promise.all([
        fetchGatewayConfigForAdmin(),
        fetchAdminOrders(orderFilter, 100),
        fetchOrderStats(),
        fetchAdminWebhookEvents(30),
        fetchAdminAuditLogs(30),
      ]);
      setGatewayConfig(gw);
      setPendingOrders(ords);
      setOrderStats(stats);
      setWebhookEvents(events);
      setAuditLogs(logs);
      await loadPaidContent();
      setLastRefreshedAt(new Date());
    } catch (e) {
      console.warn("Orders/GW load note:", e);
    } finally {
      setIsLoadingOrders(false);
    }
  };

  const loadPaidContent = async () => {
    if (!isSupabaseConfigured()) return;
    setPaidContentLoading(true);
    try {
      const [s, c, t] = await Promise.all([
        supabase.from("subjects").select("id, name, is_premium").order("order_index", { ascending: true }),
        supabase.from("chapters").select("id, name, is_premium").order("order_index", { ascending: true }),
        supabase.from("topics").select("id, name, is_premium").order("order_index", { ascending: true }),
      ]);
      setPaidSubjects((s.data || []).map((r: any) => ({ id: r.id, name: r.name || r.id, isPremium: Boolean(r.is_premium) })));
      setPaidChapters((c.data || []).map((r: any) => ({ id: r.id, name: r.name || r.id, isPremium: Boolean(r.is_premium) })));
      setPaidTopics((t.data || []).map((r: any) => ({ id: r.id, name: r.name || r.id, isPremium: Boolean(r.is_premium) })));
    } catch (e) {
      console.warn("Paid content load note:", e);
    } finally {
      setPaidContentLoading(false);
    }
  };

  const exportOrdersCsv = () => {
    const rows = visibleOrders.length ? visibleOrders : pendingOrders;
    if (!rows.length) {
      showToast("एक्सपोर्ट करने के लिए कोई ऑर्डर नहीं है।", "error");
      return;
    }
    const header = ["order_id", "user_name", "user_email", "plan_id", "amount", "status", "utr_number", "cf_payment_id", "created_at"];
    const csv = [header.join(",")]
      .concat(
        rows.map((o) =>
          header
            .map((h) => {
              const v = (o as any)[h] ?? "";
              const s = String(v).replace(/"/g, '""');
              return /[,\n"]/.test(s) ? `"${s}"` : s;
            })
            .join(",")
        )
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `disha-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("CSV डाउनलोड हो गया।", "success");
  };

  const togglePaidContent = async (table: "subjects" | "chapters" | "topics", id: string, next: boolean) => {
    if (!isSupabaseConfigured()) return;
    const setter =
      table === "subjects" ? setPaidSubjects : table === "chapters" ? setPaidChapters : setPaidTopics;
    // optimistic
    setter((prev) => prev.map((r) => (r.id === id ? { ...r, isPremium: next } : r)));
    const { error } = await supabase.from(table).update({ is_premium: next }).eq("id", id);
    if (error) {
      // rollback
      setter((prev) => prev.map((r) => (r.id === id ? { ...r, isPremium: !next } : r)));
      triggerHaptic("warning");
      showToast(`Paid टॉगल विफल: ${error.message}`, "error");
    } else {
      triggerHaptic("success");
      showToast(next ? "आइटम Paid में जोड़ दिया गया।" : "आइटम Free में बदल दिया गया।", "success");
    }
  };

  useEffect(() => {
    if (activeTab === "gateway" || activeTab === "orders") {
      setIsLoadingOrders(true);
      loadGatewayAndOrders();
    }
  }, [activeTab, orderFilter]);

  // Save Gateway & UPI Settings
  const handleSaveGatewayConfig = async () => {
    triggerHaptic("medium");
    playClickSound();
    setIsSaving(true);
    const res = await savePaymentGatewayConfigToCloud(gatewayConfig, adminEmail);
    setIsSaving(false);
    if (res.success) {
      triggerHaptic("success");
      showToast("गेटवे व UPI सेटिंग्स Supabase पर सफलतापूर्वक अपडेट हो गईं!", "success");
    } else {
      triggerHaptic("warning");
      showToast(`सेव करने में त्रुटि: ${res.error}`, "error");
    }
  };

  // Master VIP program switch
  const handleToggleVipProgram = async () => {
    triggerHaptic("medium");
    playClickSound();
    const next = !monetization.vip_enabled;
    if (next && !window.confirm("VIP प्रोग्राम चालू करें? छात्रों को प्लान्स दिखेंगे और लॉक्ड फीचर्स पर पेवॉल लागू होगा।")) {
      return;
    }
    if (!next && !window.confirm("VIP प्रोग्राम बंद करें? ऐप तुरंत 100% फ्री हो जाएगा और नए पेमेंट रुक जाएंगे।")) {
      return;
    }
    setIsTogglingVip(true);
    const res = await saveMonetizationConfigToCloud(
      { ...monetization, vip_enabled: next },
      adminEmail
    );
    setIsTogglingVip(false);
    if (res.success) {
      setMonetization((prev) => ({ ...prev, vip_enabled: next }));
      triggerHaptic("success");
      showToast(next ? "VIP प्रोग्राम चालू हो गया — प्लान्स लाइव हैं!" : "VIP प्रोग्राम बंद — ऐप अब 100% फ्री है।", "success");
    } else {
      triggerHaptic("warning");
      showToast(`सेव करने में त्रुटि: ${res.error}`, "error");
    }
  };

  // Verify saved Cashfree credentials against the live API
  const handleTestGateway = async () => {
    triggerHaptic("light");
    setIsTestingGateway(true);
    const res = await testCashfreeConnection();
    setIsTestingGateway(false);
    if (res.success) {
      triggerHaptic("success");
      showToast(`Cashfree क्रेडेंशियल्स सही हैं (${res.environment || "PRODUCTION"}).`, "success");
    } else {
      triggerHaptic("warning");
      showToast(res.error || "Cashfree कनेक्शन विफल रहा।", "error");
    }
  };

  // Manual VIP grant / revoke
  const handleGrantVip = async () => {
    const identifier = grantForm.identifier.trim();
    if (!identifier) {
      showToast("छात्र का ईमेल या User ID दर्ज करें।", "error");
      return;
    }
    triggerHaptic("medium");
    setIsGrantingVip(true);
    const isEmail = identifier.includes("@");
    const res = await grantVipAccess({
      email: isEmail ? identifier : undefined,
      userId: isEmail ? undefined : identifier,
      planId: grantForm.planId,
      days: grantForm.days,
    });
    setIsGrantingVip(false);
    if (res.success) {
      triggerHaptic("success");
      showToast(`VIP सक्रिय हो गया${res.expiresAt ? ` — ${new Date(res.expiresAt).toLocaleDateString("hi-IN")} तक` : ""}.`, "success");
      setGrantForm((prev) => ({ ...prev, identifier: "" }));
      loadGatewayAndOrders();
    } else {
      triggerHaptic("warning");
      showToast(res.error || "VIP ग्रांट नहीं हो सका।", "error");
    }
  };

  const handleRevokeVip = async () => {
    const identifier = grantForm.identifier.trim();
    if (!identifier) {
      showToast("छात्र का ईमेल या User ID दर्ज करें।", "error");
      return;
    }
    if (!window.confirm("इस छात्र का VIP एक्सेस तुरंत हटाना है?")) return;
    triggerHaptic("warning");
    setIsGrantingVip(true);
    const isEmail = identifier.includes("@");
    const res = await revokeVipAccess({
      email: isEmail ? identifier : undefined,
      userId: isEmail ? undefined : identifier,
    });
    setIsGrantingVip(false);
    if (res.success) {
      showToast("VIP एक्सेस हटा दिया गया।", "success");
      loadGatewayAndOrders();
    } else {
      showToast(res.error || "VIP रिवोक नहीं हो सका।", "error");
    }
  };

  // Add a brand-new plan (full admin control)
  const handleAddPlan = () => {
    const id = `plan_${Date.now().toString(36)}`;
    setPlans((prev) => [
      ...prev,
      {
        id,
        name: "New Plan",
        hindiName: "नया प्लान",
        amount: 99,
        originalAmount: 199,
        duration: "30 दिन",
        durationDays: 30,
        enabled: true,
        features: ["सभी VIP फीचर्स अनलॉक"],
      },
    ]);
    showToast("नया प्लान जोड़ा गया — नाम, कीमत और अवधि सेट करके सेव करें।", "success");
  };

  const handleDeletePlan = (index: number) => {
    const plan = plans[index];
    if (!window.confirm(`प्लान "${plan.name}" हटाना है?`)) return;
    setPlans((prev) => prev.filter((_, i) => i !== index));
  };

  // Approve student UPI payment
  const handleApproveOrder = async (order: StudentOrderRecord) => {
    triggerHaptic("medium");
    setConfirmDialog({
      isOpen: true,
      title: "VIP मंजूर करें",
      message: `क्या आप ${order.user_name || order.user_email || "छात्र"} का VIP प्लान मंजूर करना चाहते हैं?`,
      confirmText: "मंजूर करें",
      onConfirm: async () => {
        setConfirmDialog((d) => ({ ...d, isOpen: false }));
        const res = await approveStudentOrder(order);
        if (res.success) {
          triggerHaptic("success");
          showToast("VIP पास सफलतापूर्वक सक्रिय कर दिया गया!", "success");
          setPendingOrders((prev) => prev.filter((o) => o.order_id !== order.order_id));
        } else {
          triggerHaptic("warning");
          showToast(`स्वीकृत करने में त्रुटि: ${res.error}`, "error");
        }
      },
    });
  };

  // Reject student payment
  const handleRejectOrder = async (orderId: string) => {
    triggerHaptic("warning");
    setConfirmDialog({
      isOpen: true,
      title: "ऑर्डर खारिज करें",
      message: "खारिज करने का कारण दर्ज करें (वैकल्पिक)",
      confirmText: "खारिज करें",
      onConfirm: async () => {
        setConfirmDialog((d) => ({ ...d, isOpen: false }));
        const res = await rejectStudentOrder(orderId, "अमान्य UTR या भुगतान नहीं मिला");
        if (res.success) {
          showToast("ऑर्डर खारिज कर दिया गया।", "error");
          setPendingOrders((prev) => prev.filter((o) => o.order_id !== orderId));
        }
      },
    });
  };

  // Manual reconciliation — backend re-verifies with Cashfree before any activation.
  const handleReconcileOrder = async () => {
    const id = reconcileOrderId.trim();
    if (!id) {
      showToast("कृपया Order ID दर्ज करें।", "error");
      return;
    }
    triggerHaptic("medium");
    setIsReconciling(true);
    const res = await reconcileAdminOrder(id);
    setIsReconciling(false);
    if (res.success) {
      triggerHaptic("success");
      showToast(
        res.alreadyPaid
          ? "यह ऑर्डर पहले ही सत्यापित व सक्रिय है।"
          : `सत्यापन संपन्न — स्थिति: ${res.status || "PAID"}`,
        "success"
      );
      setReconcileOrderId("");
      await loadGatewayAndOrders();
    } else {
      triggerHaptic("warning");
      showToast(`रिकॉन्सिलेशन विफल: ${res.error}`, "error");
    }
  };

  // Reset to Factory Defaults
  const handleResetDefaults = async () => {
    if (!window.confirm("क्या आप वाकई सभी सेटिंग्स को फ़ैक्ट्री डिफ़ॉल्ट पर रीसेट करना चाहते हैं?")) {
      return;
    }
    triggerHaptic("warning");
    setIsSaving(true);
    await savePremiumPlansToCloud(DEFAULT_PREMIUM_PLANS, adminEmail);
    await savePaywallRulesToCloud(DEFAULT_PAYWALL_RULES, adminEmail);
    setPlans([...DEFAULT_PREMIUM_PLANS]);
    setRules({ ...DEFAULT_PAYWALL_RULES });
    setIsSaving(false);
    triggerHaptic("success");
    showToast("सभी सेटिंग्स डिफ़ॉल्ट पर रीसेट हो गईं!", "success");
  };

  // Plan attribute update
  const handleUpdatePlan = (index: number, updates: Partial<AdminPremiumPlan>) => {
    setPlans((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...updates };
      return next;
    });
  };

  // Add feature point to plan
  const handleAddFeatureToPlan = (planIndex: number) => {
    if (!newFeatureText.trim()) return;
    setPlans((prev) => {
      const next = [...prev];
      const target = next[planIndex];
      next[planIndex] = {
        ...target,
        features: [...target.features, newFeatureText.trim()],
      };
      return next;
    });
    setNewFeatureText("");
  };

  // Remove feature point from plan
  const handleRemoveFeatureFromPlan = (planIndex: number, featIndex: number) => {
    setPlans((prev) => {
      const next = [...prev];
      const target = next[planIndex];
      next[planIndex] = {
        ...target,
        features: target.features.filter((_, i) => i !== featIndex),
      };
      return next;
    });
  };

  const visibleOrders = pendingOrders.filter((order) => {
    const q = debouncedSearch;
    if (!q) return true;
    return (
      String(order.order_id || "").toLowerCase().includes(q) ||
      String(order.user_email || "").toLowerCase().includes(q) ||
      String(order.user_name || "").toLowerCase().includes(q) ||
      String(order.utr_number || "").toLowerCase().includes(q) ||
      String(order.plan_id || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 select-none">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-black border transition-all animate-fadeIn ${
            toast.type === "success"
              ? "bg-emerald-950 border-emerald-500/50 text-emerald-300"
              : "bg-rose-950 border-rose-500/50 text-rose-300"
          }`}
        >
          {toast.type === "success" ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 text-rose-400" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* 1. Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-[#171329] via-[#221C38] to-[#171329] border border-[#7045D8]/40 shadow-xl text-white">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-black shadow-lg shadow-amber-500/30 shrink-0">
            <Crown className="w-6 h-6 fill-black" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight">
                VIP Plans & Paywall Manager
              </h2>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#7045D8] text-white uppercase tracking-wider">
                Full Control
              </span>
            </div>
            <p className="text-xs text-[#A78BFA] mt-0.5">
              कंट्रोल करें कि कौनसी सुविधाएं मुफ़्त रहेंगी, कौनसी VIP पास में, और प्लान्स की कीमतें तुरंत अपडेट करें।
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={
              activeTab === "paywall"
                ? handleSavePaywallRules
                : activeTab === "plans"
                ? handleSavePlans
                : activeTab === "gateway"
                ? handleSaveGatewayConfig
                : loadGatewayAndOrders
            }
            disabled={isSaving || (activeTab === "orders" && isLoadingOrders)}
            className="px-4 py-2.5 rounded-xl bg-[#7045D8] hover:bg-[#5e34ca] text-white text-xs font-black shadow-lg shadow-[#7045D8]/30 flex items-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            {isSaving || (activeTab === "orders" && isLoadingOrders) ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : activeTab === "orders" ? (
              <RefreshCw className="w-4 h-4" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {isSaving
                ? "सेव हो रहा है..."
                : activeTab === "orders"
                ? "रिफ्रेश करें"
                : "सेटिंग्स सेव करें"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isSaving}
            title="फ़ैक्ट्री डिफ़ॉल्ट पर रीसेट करें"
            aria-label="फ़ैक्ट्री डिफ़ॉल्ट पर रीसेट करें"
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. MASTER VIP PROGRAM SWITCH */}
      <div
        className={`p-5 rounded-3xl border shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          monetization.vip_enabled
            ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800"
            : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700"
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              monetization.vip_enabled
                ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"
                : "bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
            }`}
          >
            <Power className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                VIP प्रोग्राम मास्टर स्विच
              </h3>
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  monetization.vip_enabled
                    ? "bg-emerald-500 text-white"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                {monetization.vip_enabled ? "LIVE • पेमेंट चालू" : "OFF • ऐप 100% फ्री"}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {monetization.vip_enabled
                ? "छात्रों को प्लान्स दिख रहे हैं और पेवॉल नियम लागू हैं। बंद करने पर सब कुछ तुरंत फ्री हो जाएगा।"
                : "अभी कोई पेवॉल या पेमेंट नहीं है। चालू करने पर ही प्लान्स और Cashfree चेकआउट लाइव होंगे।"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleVipProgram}
          disabled={isTogglingVip}
          className={`px-5 py-3 rounded-2xl text-xs font-black flex items-center justify-center gap-2 shrink-0 active:scale-95 transition-all cursor-pointer disabled:opacity-50 ${
            monetization.vip_enabled
              ? "bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30"
              : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30"
          }`}
        >
          {isTogglingVip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
          <span>{monetization.vip_enabled ? "VIP बंद करें (फ्री मोड)" : "VIP चालू करें"}</span>
        </button>
      </div>

      {/* 3. Top Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">सक्रिय प्लान्स (Active Plans)</p>
          <p className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1">
            {plans.filter((p) => p.enabled !== false).length} / {plans.length}
          </p>
          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">स्टार्टर: ₹{plans[0]?.amount || 49}</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">पेमेंट गेटवे स्थिति</p>
          <p
            className={`text-lg sm:text-xl font-black mt-1 ${
              monetization.vip_enabled
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {monetization.vip_enabled ? "VIP LIVE" : "फ्री मोड"}
          </p>
          <span className="text-[10px] text-slate-500 font-bold">
            {gatewayConfig.cashfree?.enabled ? "Cashfree ON" : "Cashfree OFF"} •{" "}
            {gatewayConfig.upi?.enabled ? "UPI QR ON" : "UPI QR OFF"}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">लंबित सत्यापन (Pending UPI)</p>
          <p className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {pendingOrders.length} छात्र
          </p>
          <span className="text-[10px] text-slate-500 font-bold">UTR सत्यापन हेतु</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">कुल राजस्व (Paid)</p>
          <p className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            ₹{(orderStats?.totalRevenue ?? 0).toLocaleString("en-IN")}
          </p>
          <span className="text-[10px] text-slate-500 font-bold">
            आज ₹{(orderStats?.revenueToday ?? 0).toLocaleString("en-IN")} • 30 दिन ₹
            {(orderStats?.revenue30d ?? 0).toLocaleString("en-IN")}
          </span>
        </div>
      </div>

      {/* 3. Sub-Tab Switcher */}
      <div
        role="tablist"
        aria-label="पेमेंट और VIP टैब्स"
        className="flex flex-wrap items-center gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-fit"
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setActiveTab("paywall");
          }}
          role="tab"
          aria-selected={activeTab === "paywall"}
          className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === "paywall"
              ? "bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/30"
              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>1. पेवॉल नियम</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setActiveTab("plans");
          }}
          role="tab"
          aria-selected={activeTab === "plans"}
          className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === "plans"
              ? "bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/30"
              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <Crown className="w-3.5 h-3.5 text-amber-400" />
          <span>2. प्लान्स व कीमतें</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setActiveTab("gateway");
          }}
          role="tab"
          aria-selected={activeTab === "gateway"}
          className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === "gateway"
              ? "bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/30"
              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <CreditCard className="w-3.5 h-3.5 text-teal-400" />
          <span>3. गेटवे व UPI सेटिंग्स</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setActiveTab("orders");
          }}
          role="tab"
          aria-selected={activeTab === "orders"}
          className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === "orders"
              ? "bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/30"
              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5 text-emerald-400" />
          <span>4. पेमेंट्स सत्यापन</span>
          {pendingOrders.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white font-mono text-[10px] font-black">
              {pendingOrders.length}
            </span>
          )}
        </button>
      </div>

      {/* 4. TAB 1: PAYWALL RULES CONFIGURATION */}
      {activeTab === "paywall" && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs">
            💡 <strong>सुझाव:</strong> यहां आप जो भी नियम बदलेंगे, वे तुरंत सभी विद्यार्थियों के फोन और वेबसाइट पर लागू हो जाएंगे। किसी भी बदलाव के बाद ऊपर दिए गए <strong>"सेटिंग्स सेव करें"</strong> बटन पर क्लिक करना न भूलें।
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Rule 1: Disha AI Tutor */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900 dark:text-white">
                      Disha AI Tutor (24x7 डाउट सॉल्वर)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      विद्यार्थी द्वारा AI से कठिन प्रश्नों का हल व व्याख्या पूछना
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  एक्सेस मोड (Access Mode):
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "free", label: "सबके लिए मुफ़्त" },
                    { id: "limited_free", label: "दैनिक फ्री लिमिट" },
                    { id: "vip_only", label: "केवल VIP पास" },
                  ].map((modeOption) => (
                    <button
                      key={modeOption.id}
                      type="button"
                      onClick={() =>
                        setRules((prev) => ({
                          ...prev,
                          ai_tutor: {
                            ...prev.ai_tutor,
                            mode: modeOption.id as any,
                          },
                        }))
                      }
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all border text-center cursor-pointer ${
                        rules.ai_tutor.mode === modeOption.id
                          ? "bg-[#7045D8] border-[#7045D8] text-white shadow-xs"
                          : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {modeOption.label}
                    </button>
                  ))}
                </div>

                {rules.ai_tutor.mode === "limited_free" && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      मुफ़्त यूज़र्स हेतु दैनिक प्रश्न सीमा (Questions / Day):
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={rules.ai_tutor.freeDailyLimit}
                      onChange={(e) =>
                        setRules((prev) => ({
                          ...prev,
                          ai_tutor: {
                            ...prev.ai_tutor,
                            freeDailyLimit: Math.max(1, parseInt(e.target.value) || 1),
                          },
                        }))
                      }
                      className="w-20 px-2 py-1 text-center font-black rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Rule 2: Live Mock Tests */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900 dark:text-white">
                      RPSC व RSMSSB Mock Tests & Live Series
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      RAS, 2nd Grade, 3rd Grade, CET फुल टेस्ट पेपर्स
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  एक्सेस मोड (Access Mode):
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "free", label: "सभी टेस्ट मुफ़्त" },
                    { id: "limited_free", label: "डेमो फ्री टेस्ट्स" },
                    { id: "vip_only", label: "केवल VIP पास" },
                  ].map((modeOption) => (
                    <button
                      key={modeOption.id}
                      type="button"
                      onClick={() =>
                        setRules((prev) => ({
                          ...prev,
                          mock_tests: {
                            ...prev.mock_tests,
                            mode: modeOption.id as any,
                          },
                        }))
                      }
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all border text-center cursor-pointer ${
                        rules.mock_tests.mode === modeOption.id
                          ? "bg-[#7045D8] border-[#7045D8] text-white shadow-xs"
                          : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {modeOption.label}
                    </button>
                  ))}
                </div>

                {rules.mock_tests.mode === "limited_free" && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      मुफ़्त यूज़र्स हेतु उपलब्ध डेमो टेस्ट संख्या:
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={rules.mock_tests.freeDemoTestsCount}
                      onChange={(e) =>
                        setRules((prev) => ({
                          ...prev,
                          mock_tests: {
                            ...prev.mock_tests,
                            freeDemoTestsCount: Math.max(1, parseInt(e.target.value) || 1),
                          },
                        }))
                      }
                      className="w-20 px-2 py-1 text-center font-black rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Rule 3: State Merit Rank */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                    All-Rajasthan Realtime Merit Rank
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    हज़ारों छात्रों के बीच राज्यस्तरीय रैंक व परसेंटाइल प्रदर्शन
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRules((prev) => ({
                    ...prev,
                    state_merit_rank: {
                      ...prev.state_merit_rank,
                      isVipOnly: !prev.state_merit_rank.isVipOnly,
                    },
                  }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  rules.state_merit_rank.isVipOnly
                    ? "bg-amber-500 text-black shadow-xs"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {rules.state_merit_rank.isVipOnly ? "केवल VIP 👑" : "मुफ़्त (Free)"}
              </button>
            </div>

            {/* Rule 4: Detailed Explanations */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                    विस्तृत उत्तर व्याख्या व शॉर्ट ट्रिक्स
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    प्रत्येक प्रश्न के नीचे प्रामाणिक व्याख्या व समाधान
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRules((prev) => ({
                    ...prev,
                    detailed_explanations: {
                      ...prev.detailed_explanations,
                      isVipOnly: !prev.detailed_explanations.isVipOnly,
                    },
                  }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  rules.detailed_explanations.isVipOnly
                    ? "bg-amber-500 text-black shadow-xs"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {rules.detailed_explanations.isVipOnly ? "केवल VIP 👑" : "मुफ़्त (Free)"}
              </button>
            </div>

            {/* Rule 5: Mistake Bank */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                    मिस्टेक बैंक (गलत प्रश्नों का ऑटो-रिवीज़न)
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    गलत प्रश्नों को सेव कर दोबारा अभ्यास कराने का फ़ीचर
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRules((prev) => ({
                    ...prev,
                    mistake_bank: {
                      ...prev.mistake_bank,
                      isVipOnly: !prev.mistake_bank.isVipOnly,
                    },
                  }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  rules.mistake_bank.isVipOnly
                    ? "bg-amber-500 text-black shadow-xs"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {rules.mistake_bank.isVipOnly ? "केवल VIP 👑" : "मुफ़्त (Free)"}
              </button>
            </div>

            {/* Rule 6: 1v1 Battle Mode */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <Swords className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                    1v1 लाइव क्विज़ मुकाबला (Battle Mode)
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    छात्रों के बीच लाइव मल्टीप्लेयर क्विज़ रूम
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRules((prev) => ({
                    ...prev,
                    live_battle: {
                      ...prev.live_battle,
                      isVipOnly: !prev.live_battle.isVipOnly,
                    },
                  }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  rules.live_battle.isVipOnly
                    ? "bg-amber-500 text-black shadow-xs"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {rules.live_battle.isVipOnly ? "केवल VIP 👑" : "मुफ़्त (Free)"}
              </button>
            </div>

            {/* Rule 7: PDF Export */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Download className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                    PDF टेस्ट पेपर डाउनलोड व एक्सपोर्ट
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    प्रिंट-योग्य ऑफ़लाइन पीडीएफ टेस्ट पेपर्स डाउनलोड
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRules((prev) => ({
                    ...prev,
                    pdf_export: {
                      ...prev.pdf_export,
                      isVipOnly: !prev.pdf_export.isVipOnly,
                    },
                  }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  rules.pdf_export.isVipOnly
                    ? "bg-amber-500 text-black shadow-xs"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {rules.pdf_export.isVipOnly ? "केवल VIP 👑" : "मुफ़्त (Free)"}
              </button>
            </div>

            {/* Rule 8: 100% Ad-Free */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                    100% विज्ञापन-मुक्त अनुभव
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    प्रीमियम यूज़र्स हेतु पूर्णतः ध्यान-भंग मुक्त इंटरफ़ेस
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRules((prev) => ({
                    ...prev,
                    ad_free: {
                      ...prev.ad_free,
                      isVipOnly: !prev.ad_free.isVipOnly,
                    },
                  }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  rules.ad_free.isVipOnly
                    ? "bg-amber-500 text-black shadow-xs"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {rules.ad_free.isVipOnly ? "केवल VIP 👑" : "मुफ़्त (Free)"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. TAB 2: PRICING & PLANS CONFIGURATION */}
      {activeTab === "plans" && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-indigo-800 dark:text-indigo-300">
              💡 <strong>पूरा कंट्रोल:</strong> प्लान जोड़ें/हटाएं, कीमत, MRP, अवधि (दिन) और फीचर्स बदलें। यहां सेव करते ही
              Cashfree चेकआउट और VIP एक्टिवेशन दोनों इसी कीमत व अवधि का उपयोग करेंगे।
            </p>
            <button
              type="button"
              onClick={handleAddPlan}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>नया प्लान जोड़ें</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {plans.map((plan, index) => {
              const isEditing = editingPlanIndex === index;

              return (
                <div
                  key={plan.id}
                  className={`p-5 rounded-3xl border transition-all ${
                    plan.enabled !== false
                      ? "bg-white dark:bg-[#1E2330] border-slate-200 dark:border-slate-800 shadow-md"
                      : "bg-slate-50 dark:bg-slate-900/60 border-dashed border-slate-300 dark:border-slate-700 opacity-70"
                  }`}
                >
                  {/* Top Status & Enable Switch */}
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                      Tier {index + 1} • {plan.id}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={plan.enabled !== false}
                          onChange={(e) => handleUpdatePlan(index, { enabled: e.target.checked })}
                          className="rounded text-[#7045D8] focus:ring-[#7045D8]"
                        />
                        <span>{plan.enabled !== false ? "सक्रिय" : "छिपा"}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(index)}
                        title="प्लान हटाएं"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Plan Details Form */}
                  <div className="space-y-3 pt-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 block mb-1">
                        प्लान का नाम (Plan Name):
                      </label>
                      <input
                        type="text"
                        value={plan.name}
                        onChange={(e) => handleUpdatePlan(index, { name: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-xl text-xs font-black border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          बिक्री मूल्य (Selling ₹):
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={plan.amount}
                          onChange={(e) => handleUpdatePlan(index, { amount: Math.max(1, parseInt(e.target.value) || 1) })}
                          className="w-full px-3 py-1.5 rounded-xl text-xs font-black border border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          वास्तविक मूल्य (MRP ₹):
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={plan.originalAmount}
                          onChange={(e) => handleUpdatePlan(index, { originalAmount: Math.max(1, parseInt(e.target.value) || 1) })}
                          className="w-full px-3 py-1.5 rounded-xl text-xs font-black border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-400 line-through"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          वैधता (Text):
                        </label>
                        <input
                          type="text"
                          value={plan.duration}
                          onChange={(e) => handleUpdatePlan(index, { duration: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          दिन (Days):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={36500}
                          value={plan.durationDays ?? 30}
                          onChange={(e) =>
                            handleUpdatePlan(index, {
                              durationDays: Math.max(1, Math.min(36500, parseInt(e.target.value) || 30)),
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-xl text-xs font-black border border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-800 dark:text-indigo-300"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          टैग:
                        </label>
                        <input
                          type="text"
                          value={plan.tag || ""}
                          onChange={(e) => handleUpdatePlan(index, { tag: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300"
                          placeholder="🔥 लोकप्रिय"
                        />
                      </div>
                    </div>

                    {/* Is Popular Switch */}
                    <div className="pt-1 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                      <span>सर्वाधिक लोकप्रिय हाइलाइट (Best Seller):</span>
                      <input
                        type="checkbox"
                        checked={Boolean(plan.isPopular)}
                        onChange={(e) => handleUpdatePlan(index, { isPopular: e.target.checked })}
                        className="rounded text-amber-500 focus:ring-amber-500"
                      />
                    </div>

                    {/* Features Points Editor */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold text-slate-500">
                          विशेष लाभ (Features List):
                        </label>
                        <span className="text-[10px] text-slate-400">{plan.features.length} बिंदु</span>
                      </div>

                      <div className="space-y-1.5 max-h-36 overflow-y-auto no-scrollbar">
                        {plan.features.map((feat, featIdx) => (
                          <div
                            key={featIdx}
                            className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300"
                          >
                            <span className="truncate flex-1">{feat}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveFeatureFromPlan(index, featIdx)}
                              className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Add new feature inline */}
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingPlanIndex === index ? newFeatureText : ""}
                          onFocus={() => setEditingPlanIndex(index)}
                          onChange={(e) => setNewFeatureText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleAddFeatureToPlan(index);
                            }
                          }}
                          placeholder="+ नया फ़ीचर जोड़ें..."
                          className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddFeatureToPlan(index)}
                          className="px-2 py-1 bg-[#7045D8] hover:bg-[#5e34ca] text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. TAB 3: PAYMENT GATEWAY & UPI CONFIGURATION */}
      {activeTab === "gateway" && (
        <div className="space-y-5">
          <div className="p-4 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-800 dark:text-teal-300 text-xs">
            ⚡ <strong>पेमेंट गेटवे नियंत्रण:</strong> यहां से आप <strong>Cashfree Gateway</strong> और <strong>डायरेक्ट UPI QR कोड</strong> को पूरी तरह नियंत्रित कर सकते हैं। आप जो भी जानकारी यहां सेव करेंगे, वह सीधे डेटाबेस में अपडेट होगी।
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Box A: Direct UPI & Dynamic QR Code */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-emerald-500/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900 dark:text-white">
                      डायरेक्ट UPI व QR कोड भुगतान
                    </h3>
                    <p className="text-[11px] text-slate-500">PhonePe, GPay, Paytm, BHIM</p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gatewayConfig.upi?.enabled)}
                    onChange={(e) =>
                      setGatewayConfig((prev) => ({
                        ...prev,
                        upi: { ...prev.upi, enabled: e.target.checked },
                      }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    आपकी UPI ID (जिस पर पैसे प्राप्त होंगे):
                  </label>
                  <input
                    type="text"
                    value={gatewayConfig.upi?.upiId || ""}
                    onChange={(e) =>
                      setGatewayConfig((prev) => ({
                        ...prev,
                        upi: { ...prev.upi, upiId: e.target.value.trim() },
                      }))
                    }
                    placeholder="e.g. jagdishpaliyaljat@okhdfcbank"
                    className="w-full px-3.5 py-2 rounded-xl text-xs font-mono font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    विद्यार्थी को इसी UPI ID का डायनामिक QR कोड व डायरेक्ट पे लिंक दिखाया जाता है।
                  </span>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    प्राप्तकर्ता का नाम (Payee Name):
                  </label>
                  <input
                    type="text"
                    value={gatewayConfig.upi?.payeeName || ""}
                    onChange={(e) =>
                      setGatewayConfig((prev) => ({
                        ...prev,
                        upi: { ...prev.upi, payeeName: e.target.value },
                      }))
                    }
                    placeholder="Disha PYQ Online"
                    className="w-full px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Approval policy notice — auto-approve intentionally removed for security */}
                <div className="pt-2 p-3 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40">
                  <h4 className="text-xs font-black text-amber-800 dark:text-amber-300">
                    मैन्युअल वेरिफिकेशन अनिवार्य
                  </h4>
                  <p className="text-[10.5px] text-amber-700/80 dark:text-amber-400/70 mt-0.5">
                    सभी UPI भुगतान अब एडमिन द्वारा मैन्युअली वेरिफ़ाई किए जाते हैं। ऑटो-अनलॉक सुरक्षा कारणों से हटाया गया है — UTR सबमिट करते ही VIP सक्रिय नहीं होता।
                  </p>
                </div>
              </div>
            </div>

            {/* Box B: Cashfree Payment Gateway */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-[#7045D8]/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900 dark:text-white">
                      Cashfree Payment Gateway
                    </h3>
                    <p className="text-[11px] text-slate-500">Cards, NetBanking & Wallets</p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gatewayConfig.cashfree?.enabled)}
                    onChange={(e) =>
                      setGatewayConfig((prev) => ({
                        ...prev,
                        cashfree: { ...prev.cashfree, enabled: e.target.checked },
                      }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7045D8]"></div>
                </label>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-purple-500/5 dark:bg-purple-950/20 border border-purple-200/50 dark:border-purple-800/30 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      API Secrets Status:
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      Configured on Server
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    सुरक्षा हेतु <strong>CASHFREE_APP_ID</strong> और <strong>CASHFREE_SECRET_KEY</strong> सीधे Supabase Secrets (Deno.env) से लोड होते हैं और क्लाइंट को कभी नहीं भेजे जाते।
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Environment (मोड):
                  </label>
                  <select
                    value={gatewayConfig.cashfree?.environment || "SANDBOX"}
                    onChange={(e) =>
                      setGatewayConfig((prev) => ({
                        ...prev,
                        cashfree: {
                          ...prev.cashfree,
                          environment: e.target.value as "SANDBOX" | "PRODUCTION",
                        },
                      }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    <option value="PRODUCTION">PRODUCTION (लाइव भुगतान)</option>
                    <option value="SANDBOX">SANDBOX (टेस्टिंग मोड)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleTestGateway}
              disabled={isTestingGateway || isSaving}
              className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-black text-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {isTestingGateway ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />}
              <span>Cashfree कनेक्शन टेस्ट करें</span>
            </button>

            <button
              type="button"
              onClick={handleSaveGatewayConfig}
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 active:scale-95 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>गेटवे व UPI सेटिंग्स सेव करें</span>
            </button>
          </div>
        </div>
      )}

      {/* 6. TAB 4: PAYMENTS, ORDERS & REVENUE */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs">
            📋 <strong>पेमेंट कमांड सेंटर:</strong> सभी Cashfree व UPI ऑर्डर्स यहां देखें। UTR मिलान करके 1-क्लिक VIP एक्टिवेट करें, या किसी भी छात्र को मैन्युअली VIP ग्रांट/रिवोक करें।
          </div>

          {/* Revenue stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">कुल राजस्व</p>
              <p className="text-xl font-black text-emerald-800 dark:text-emerald-300 mt-1">
                ₹{(orderStats?.totalRevenue ?? 0).toLocaleString("en-IN")}
              </p>
              <span className="text-[10px] text-emerald-700/70 dark:text-emerald-400/70 font-bold">
                {orderStats?.paidOrders ?? 0} सफल पेमेंट
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-500/20">
              <p className="text-[11px] font-bold text-teal-700 dark:text-teal-400">आज की कमाई</p>
              <p className="text-xl font-black text-teal-800 dark:text-teal-300 mt-1">
                ₹{(orderStats?.revenueToday ?? 0).toLocaleString("en-IN")}
              </p>
              <span className="text-[10px] text-teal-700/70 dark:text-teal-400/70 font-bold">
                30 दिन: ₹{(orderStats?.revenue30d ?? 0).toLocaleString("en-IN")}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">लंबित सत्यापन</p>
              <p className="text-xl font-black text-amber-800 dark:text-amber-300 mt-1">
                {orderStats?.pendingOrders ?? pendingOrders.length}
              </p>
              <span className="text-[10px] text-amber-700/70 dark:text-amber-400/70 font-bold">UTR जांच बाकी</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20">
              <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400">विफल / अस्वीकृत</p>
              <p className="text-xl font-black text-rose-800 dark:text-rose-300 mt-1">
                {orderStats?.failedOrders ?? 0}
              </p>
              <span className="text-[10px] text-rose-700/70 dark:text-rose-400/70 font-bold">कुल {orderStats?.totalOrders ?? 0} ऑर्डर</span>
            </div>
          </div>

          {/* Paid content (subjects/chapters/topics) management */}
          <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-amber-500/30 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Paid (Premium) Content Management</h3>
                <p className="text-[11px] text-slate-500">
                  Subject / Chapter / Topic को Paid बनाएं — non-premium छात्रों को वे locked दिखेंगे।
                </p>
              </div>
            </div>

            {paidContentLoading ? (
              <div className="p-6 text-center text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#7045D8]" />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {[
                  { title: "Subjects", list: paidSubjects, table: "subjects" as const },
                  { title: "Chapters", list: paidChapters, table: "chapters" as const },
                  { title: "Topics", list: paidTopics, table: "topics" as const },
                ].map((group) => (
                  <div key={group.title} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-black text-slate-700 dark:text-slate-200 mb-2">
                      {group.title} ({group.list.filter((x) => x.isPremium).length} paid)
                    </p>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {group.list.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-slate-700 dark:text-slate-200">{item.name}</span>
                          <button
                            type="button"
                            onClick={() => togglePaidContent(group.table, item.id, !item.isPremium)}
                            className={`shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer ${
                              item.isPremium
                                ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                : "bg-slate-200 dark:bg-slate-700 text-slate-500"
                            }`}
                          >
                            {item.isPremium ? "PAID" : "FREE"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Manual VIP grant / revoke */}
          <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-[#7045D8]/30 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#7045D8]/10 text-[#7045D8] dark:text-[#A78BFA] flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">मैन्युअल VIP ग्रांट / रिवोक</h3>
                <p className="text-[11px] text-slate-500">
                  ऑफलाइन पेमेंट, कॉम्प पास या सपोर्ट केस के लिए — छात्र के ईमेल या User ID से सीधे एक्सेस दें।
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={grantForm.identifier}
                onChange={(e) => setGrantForm((prev) => ({ ...prev, identifier: e.target.value }))}
                placeholder="student@email.com या User ID"
                className="sm:col-span-2 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <select
                value={grantForm.planId}
                onChange={(e) => {
                  const plan = plans.find((p) => p.id === e.target.value);
                  setGrantForm((prev) => ({
                    ...prev,
                    planId: e.target.value,
                    days: plan?.durationDays || prev.days,
                  }));
                }}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.durationDays ?? 30}d)
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={36500}
                  value={grantForm.days}
                  onChange={(e) =>
                    setGrantForm((prev) => ({
                      ...prev,
                      days: Math.max(1, Math.min(36500, parseInt(e.target.value) || 30)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl text-xs font-black border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  title="दिन"
                />
                <span className="text-[11px] font-bold text-slate-500 shrink-0">दिन</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleGrantVip}
                disabled={isGrantingVip}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
              >
                {isGrantingVip ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                <span>VIP दें</span>
              </button>
              <button
                type="button"
                onClick={handleRevokeVip}
                disabled={isGrantingVip}
                className="px-4 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-black flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
              >
                <UserX className="w-4 h-4" />
                <span>VIP हटाएं</span>
              </button>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar">
              {[
                { id: "pending", label: "लंबित" },
                { id: "paid", label: "सफल" },
                { id: "failed", label: "विफल" },
                { id: "all", label: "सभी" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    setOrderFilter(f.id as AdminOrderFilter);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap cursor-pointer ${
                    orderFilter === f.id
                      ? "bg-[#7045D8] text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="ईमेल, नाम, UTR या Order ID खोजें..."
                className="w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            {lastRefreshedAt && (
              <span className="text-[10px] text-slate-400 font-bold whitespace-nowrap">
                अंतिम अपडेट: {lastRefreshedAt.toLocaleTimeString("hi-IN")}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setIsLoadingOrders(true);
                loadGatewayAndOrders();
              }}
              disabled={isLoadingOrders}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              aria-label="रिफ्रेश करें"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? "animate-spin" : ""}`} />
              <span>रिफ्रेश</span>
            </button>
            <button
              type="button"
              onClick={exportOrdersCsv}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              aria-label="CSV एक्सपोर्ट"
              title="ऑर्डर्स CSV में एक्सपोर्ट करें"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>

          {isLoadingOrders ? (
            <div className="p-12 text-center text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-[#7045D8]" />
              <p className="text-xs font-bold mt-2">पेमेंट्स लोड हो रहे हैं...</p>
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="p-12 rounded-3xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-base font-black text-slate-900 dark:text-white">इस फ़िल्टर में कोई ऑर्डर नहीं है</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                नए भुगतान आने पर वे यहां स्वतः दिखाई देंगे। दूसरा फ़िल्टर चुनकर सभी ऑर्डर्स देख सकते हैं।
              </p>
            </div>
          ) : (
            <div className="rounded-3xl bg-white dark:bg-[#1E2330] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-3.5">विद्यार्थी (Student)</th>
                      <th className="p-3.5">प्लान (Plan)</th>
                      <th className="p-3.5">राशि</th>
                      <th className="p-3.5">UTR / Ref No.</th>
                      <th className="p-3.5">स्थिति</th>
                      <th className="p-3.5">तारीख</th>
                      <th className="p-3.5 text-right">कार्रवाई</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visibleOrders.map((order) => {
                      const isPending = order.status === "PENDING" || order.status === "PENDING_VERIFICATION";
                      const statusStyles =
                        order.status === "PAID"
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : isPending
                          ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                          : "bg-rose-500/10 text-rose-600 dark:text-rose-400";
                      return (
                        <tr key={order.order_id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <td className="p-3.5">
                            <strong className="block text-slate-900 dark:text-white">
                              {order.user_name || "विद्यार्थी"}
                            </strong>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {order.user_email || order.user_id.slice(0, 8)}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 rounded-md bg-[#7045D8]/10 text-[#7045D8] dark:text-[#A78BFA] font-black uppercase text-[10px]">
                              {order.plan_id}
                            </span>
                          </td>
                          <td className="p-3.5 font-mono font-black text-emerald-600 dark:text-emerald-400">
                            ₹{order.amount}
                          </td>
                          <td className="p-3.5 font-mono font-black text-slate-900 dark:text-white select-all">
                            <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                              {order.utr_number || order.cf_payment_id || "—"}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <span className={`px-2 py-1 rounded-lg font-black text-[10px] uppercase ${statusStyles}`}>
                              {order.status}
                            </span>
                          </td>
                          <td className="p-3.5 text-slate-500 text-[11px]">
                            {order.created_at ? new Date(order.created_at).toLocaleString("hi-IN") : "—"}
                          </td>
                          <td className="p-3.5 text-right">
                            {isPending ? (
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleApproveOrder(order)}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1 cursor-pointer shadow-sm active:scale-95"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>स्वीकृत</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectOrder(order.order_id)}
                                  className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-xs cursor-pointer"
                                >
                                  खारिज
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(order.order_id);
                                    showToast("Order ID कॉपी हो गया।", "success");
                                  }}
                                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-[#7045D8] cursor-pointer"
                                  aria-label="Copy Order ID"
                                  title="Order ID कॉपी करें"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <span className="text-[11px] text-slate-400 font-bold">
                                  {order.status === "PAID" ? "पूर्ण" : "—"}
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Manual reconciliation + operational diagnostics */}
          <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#1E2330] border border-[#7045D8]/30 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <RefreshCw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">मैन्युअल रिकॉन्सिलेशन एवं ऑडिट</h3>
                <p className="text-[11px] text-slate-500">
                  बैकएंड Cashfree से दोबारा सत्यापन करता है — एडमिन क्लिक से कभी भी बिना सत्यापन VIP सक्रिय नहीं होता।
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={reconcileOrderId}
                onChange={(e) => setReconcileOrderId(e.target.value)}
                placeholder="Cashfree Order ID (जैसे DPYQ_...)"
                className="flex-1 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleReconcileOrder}
                disabled={isReconciling}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isReconciling ? "animate-spin" : ""}`} />
                <span>{isReconciling ? "जांच हो रही है..." : "सत्यापित करें"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-black text-slate-700 dark:text-slate-200 mb-2">
                  वेबहुक इवेंट्स ({webhookEvents.length})
                </p>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {webhookEvents.length === 0 ? (
                    <p className="text-[11px] text-slate-400">कोई इवेंट अभी तक प्राप्त नहीं हुआ।</p>
                  ) : (
                    webhookEvents.map((e) => (
                      <div key={e.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                          {e.event_type || "—"} · {e.order_id || "—"}
                        </span>
                        <span
                          className={`font-black shrink-0 ${
                            e.processing_status === "PROCESSED"
                              ? "text-emerald-600"
                              : e.processing_status === "ERROR"
                              ? "text-rose-500"
                              : "text-amber-500"
                          }`}
                        >
                          {e.processing_status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-black text-slate-700 dark:text-slate-200 mb-2">
                  पेमेंट ऑडिट / विफल रिकॉन्सिलेशन ({auditLogs.length})
                </p>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {auditLogs.length === 0 ? (
                    <p className="text-[11px] text-slate-400">कोई ऑडिट इवें्ट नहीं मिला।</p>
                  ) : (
                    auditLogs.map((log) => (
                      <div key={log.id} className="text-[11px] leading-tight">
                        <span className="font-black text-slate-700 dark:text-slate-200">{log.event_type}</span>
                        <span className="text-slate-400"> · {log.source} · {log.order_id || "—"}</span>
                        {log.event_type.includes("RECONCILE") && log.new_status && (
                          <span className="ml-1 font-bold text-amber-600">→ {log.new_status}</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        onConfirm={confirmDialog.onConfirm}
        onClose={() => setConfirmDialog((d) => ({ ...d, isOpen: false }))}
      />
    </div>
  );
};
