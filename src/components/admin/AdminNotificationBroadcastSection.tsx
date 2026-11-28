import * as React from "react";
import { 
  Bell, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Sparkles, 
  Trash2, 
  RefreshCw,
  Megaphone,
  Target,
  Globe,
  Radio,
  ExternalLink,
  Smartphone,
  Copy,
  ChevronDown,
  ChevronUp,
  Search,
  Zap,
  RotateCcw,
  Layers,
  ArrowUpRight
} from "lucide-react";
import { 
  sendBroadcastNotification, 
  fetchActiveBroadcasts, 
  deleteBroadcastNotification, 
  normalizeAndValidateHttpUrl,
  BroadcastNotification 
} from "../../utils/broadcastNotificationService";

interface PresetTemplate {
  name: string;
  hindiTitle: string;
  title: string;
  hindiMessage: string;
  message: string;
  category: "exam" | "test" | "update" | "streak" | "general";
  priority: "low" | "normal" | "high" | "urgent";
  targetExam: string;
  actionType: "none" | "open_link" | "open_tab" | "start_test" | "open_practice";
  actionUrl?: string;
  actionPayload?: Record<string, any>;
}

const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    name: "🔴 लाइव टेस्ट शुरू",
    hindiTitle: "🔴 राज्य स्तरीय महा-मॉक टेस्ट लाइव हो चुका है!",
    title: "State-Wide Live Mock Test is Now Active!",
    hindiMessage: "RPSC / RSMSSB नवीनतम पैटर्न पर आधारित लाइव टेस्ट शुरू हो गया है। अपनी स्टेट मेरिट रैंक व विस्तृत विश्लेषण जानने के लिए अभी भाग लें।",
    message: "The new state-level live test is now live. Attempt now to view your real-time leaderboard ranking and deep analytics.",
    category: "test",
    priority: "high",
    targetExam: "all",
    actionType: "open_tab",
    actionPayload: { tab: "live_tests" },
  },
  {
    name: "📚 नया PYQ पेपर जुड़ा",
    hindiTitle: "📚 नया ओरिजिनल PYQ पेपर बैंक में जुड़ा",
    title: "New Official PYQ Paper Added to Bank",
    hindiMessage: "विगत परीक्षा का प्रामाणिक प्रश्न पत्र 100% सत्यापित उत्तर कुंजी एवं व्याख्या सहित अब उपलब्ध है। अभी अभ्यास शुरू करें।",
    message: "Authentic previous year exam paper with 100% verified answers and explanations is now live.",
    category: "exam",
    priority: "normal",
    targetExam: "all",
    actionType: "open_practice",
    actionPayload: { tab: "topics" },
  },
  {
    name: "📢 परीक्षा तिथि / एडमिट कार्ड",
    hindiTitle: "📢 आवश्यक परीक्षा तिथि एवं प्रवेश पत्र अलर्ट",
    title: "Official Exam Date & Admit Card Notice",
    hindiMessage: "आगामी भर्ती परीक्षा की आधिकारिक तिथि एवं दिशा-निर्देश बोर्ड द्वारा जारी कर दिए गए हैं। आधिकारिक प्रेस नोट तुरंत देखें।",
    message: "Important exam date notification and guidelines have been announced by the board.",
    category: "exam",
    priority: "urgent",
    targetExam: "all",
    actionType: "none",
  },
  {
    name: "🔥 दैनिक अभ्यास स्ट्रीक",
    hindiTitle: "🔥 आज का दैनिक PYQ अभ्यास पूरा करें",
    title: "Maintain Your Daily Study Streak!",
    hindiMessage: "सफलता निरंतरता से मिलती है! आज के 20 महत्वपूर्ण प्रश्न हल करके अपनी दैनिक स्ट्रीक बनाए रखें और रैंक सुधारें।",
    message: "Solve today's 20 essential questions to keep your learning streak alive and boost your accuracy.",
    category: "streak",
    priority: "normal",
    targetExam: "all",
    actionType: "open_practice",
    actionPayload: { tab: "topics" },
  },
  {
    name: "🏆 साप्ताहिक लीडरबोर्ड जारी",
    hindiTitle: "🏆 साप्ताहिक मेरिट लीडरबोर्ड जारी हो चुका है",
    title: "Weekly Merit Leaderboard Declared!",
    hindiMessage: "इस सप्ताह के टॉप 10 मेधावी अभ्यर्थियों की सूची जारी हो चुकी है। अपनी स्टेट रैंक व स्कोरकार्ड तुरंत चेक करें।",
    message: "The top 10 performing students for this week have been announced. Check your rank and score.",
    category: "test",
    priority: "normal",
    targetExam: "all",
    actionType: "open_tab",
    actionPayload: { tab: "live_tests" },
  },
  {
    name: "⚡ नया ऐप अपडेट उपलब्ध",
    hindiTitle: "⚡ दिशा 20-20 ऐप का नया अपडेट उपलब्ध है",
    title: "Disha 20-20 New Feature Update Available",
    hindiMessage: "बेहतर स्पीड, नए प्रश्न बैंक और नए टूल्स के साथ नया अपडेट आ चुका है। नवीनतम सुविधाओं के लिए ऐप अपडेट रखें।",
    message: "New version is available with faster performance and latest questions bank.",
    category: "update",
    priority: "normal",
    targetExam: "all",
    actionType: "none",
  },
];

const QUICK_EMOJIS = ["🔴", "📢", "📝", "🔥", "🏆", "⚠️", "⚡", "🎯", "✨", "🎉"];

export const AdminNotificationBroadcastSection: React.FC = () => {
  // Primary Composer State (Hindi-first)
  const [hindiTitle, setHindiTitle] = React.useState("");
  const [hindiMessage, setHindiMessage] = React.useState("");
  
  // Optional English Translation State
  const [showEnglishTranslation, setShowEnglishTranslation] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [message, setMessage] = React.useState("");

  // Targeting, Category & Action State
  const [category, setCategory] = React.useState<BroadcastNotification["category"]>("exam");
  const [priority, setPriority] = React.useState<BroadcastNotification["priority"]>("normal");
  const [targetExam, setTargetExam] = React.useState("all");
  const [actionType, setActionType] = React.useState<BroadcastNotification["actionType"]>("none");
  const [actionUrl, setActionUrl] = React.useState("");

  // Active focus tracking for Emoji bar
  const [activeInputFocus, setActiveInputFocus] = React.useState<"hindiTitle" | "hindiMessage" | "title" | "message">("hindiTitle");

  // Preview Mode: Android Lockscreen Push vs In-App Drawer Card
  const [previewMode, setPreviewMode] = React.useState<"system" | "inapp">("system");

  // Action status & loading
  const [isSending, setIsSending] = React.useState(false);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Active Broadcasts History & Filtering
  const [broadcasts, setBroadcasts] = React.useState<BroadcastNotification[]>([]);
  const [loadingHistory, setLoadingHistory] = React.useState(false);
  const [historySearch, setHistorySearch] = React.useState("");
  const [historyCategoryFilter, setHistoryCategoryFilter] = React.useState<"all" | BroadcastNotification["category"]>("all");

  const composerFormRef = React.useRef<HTMLDivElement>(null);
  const successTimerRef = React.useRef<any>(null);

  const loadBroadcasts = React.useCallback(async () => {
    setLoadingHistory(true);
    try {
      const list = await fetchActiveBroadcasts();
      setBroadcasts(list);
    } catch (err) {
      console.warn("Failed to load broadcasts:", err);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  React.useEffect(() => {
    loadBroadcasts();
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, [loadBroadcasts]);

  // Apply quick preset
  const applyTemplate = (preset: PresetTemplate) => {
    setHindiTitle(preset.hindiTitle);
    setHindiMessage(preset.hindiMessage);
    setTitle(preset.title);
    setMessage(preset.message);
    setCategory(preset.category);
    setPriority(preset.priority);
    setTargetExam(preset.targetExam);
    setActionType(preset.actionType);
    setActionUrl(preset.actionUrl || "");
    setErrorMsg(null);
  };

  // Insert emoji at cursor / active input
  const insertEmoji = (emoji: string) => {
    if (activeInputFocus === "hindiTitle") {
      setHindiTitle((prev) => `${prev} ${emoji}`.trim());
    } else if (activeInputFocus === "hindiMessage") {
      setHindiMessage((prev) => `${prev} ${emoji}`.trim());
    } else if (activeInputFocus === "title") {
      setTitle((prev) => `${prev} ${emoji}`.trim());
    } else {
      setMessage((prev) => `${prev} ${emoji}`.trim());
    }
  };

  // Copy Hindi content into English inputs as quick translation baseline
  const handleCopyHindiToEnglish = () => {
    setTitle(hindiTitle);
    setMessage(hindiMessage);
    setShowEnglishTranslation(true);
  };

  // Reuse / Clone an active broadcast back into the composer
  const handleReuseBroadcast = (item: BroadcastNotification) => {
    setHindiTitle(item.hindiTitle || item.title || "");
    setHindiMessage(item.hindiMessage || item.message || "");

    // Only expand English translation if English is distinctly different from Hindi
    const hasDistinctEnglish = Boolean(
      (item.title && item.title !== item.hindiTitle) ||
      (item.message && item.message !== item.hindiMessage)
    );

    if (hasDistinctEnglish) {
      setTitle(item.title || "");
      setMessage(item.message || "");
      setShowEnglishTranslation(true);
    } else {
      setTitle("");
      setMessage("");
      setShowEnglishTranslation(false);
    }

    setCategory(item.category || "exam");
    setPriority(item.priority || "normal");
    setTargetExam(item.targetExam || "all");
    setActionType(item.actionType || "none");
    setActionUrl(item.actionUrl || "");
    setErrorMsg(null);

    composerFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setSuccessMsg("ब्रॉडकास्ट को सफलतापूर्वक कंपोज़र में लोड कर दिया गया है!");
    if (successTimerRef.current) clearTimeout(successTimerRef.current);
    successTimerRef.current = setTimeout(() => setSuccessMsg(null), 3500);
  };

  // Send Broadcast
  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hindiTitle.trim() && !title.trim()) {
      setErrorMsg("कृपया कम से कम शीर्षक (Title) अवश्य दर्ज करें।");
      return;
    }
    if (!hindiMessage.trim() && !message.trim()) {
      setErrorMsg("कृपया संदेश (Message Body) अवश्य दर्ज करें।");
      return;
    }

    // URL validation if external link action is chosen
    let validatedUrl = actionUrl.trim();
    if (actionType === "open_link") {
      if (!validatedUrl) {
        setErrorMsg("कृपया वेबसाइट या PDF का लिंक दर्ज करें।");
        return;
      }
      const urlCheck = normalizeAndValidateHttpUrl(validatedUrl);
      if (!urlCheck.valid) {
        setErrorMsg(urlCheck.error || "कृपया मान्य HTTP/HTTPS URL दर्ज करें।");
        return;
      }
      validatedUrl = urlCheck.normalized || validatedUrl;
    }

    setIsSending(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const finalHindiTitle = hindiTitle.trim() || title.trim();
      const finalTitle = title.trim() || finalHindiTitle;
      const finalHindiMessage = hindiMessage.trim() || message.trim();
      const finalMessage = message.trim() || finalHindiMessage;

      let actionPayload: Record<string, any> | undefined = undefined;
      if (actionType === "open_tab" || actionType === "start_test") {
        actionPayload = { tab: "tests" };
      } else if (actionType === "open_practice") {
        actionPayload = { tab: "academic" };
      }

      const result = await sendBroadcastNotification({
        title: finalTitle,
        hindiTitle: finalHindiTitle,
        message: finalMessage,
        hindiMessage: finalHindiMessage,
        category,
        priority,
        targetExam,
        actionType,
        actionUrl: actionType === "open_link" ? validatedUrl : undefined,
        actionPayload,
        sentBy: "Disha Admin",
      });

      if (result.success) {
        setSuccessMsg("सूचना सफलतापूर्वक Supabase क्लाउड पर ब्रॉडकास्ट हो गई! सभी छात्र उपकरणों पर यह तुरंत लाइव दिखाई देगी।");
        setHindiTitle("");
        setHindiMessage("");
        setTitle("");
        setMessage("");
        setActionUrl("");
        setActionType("none");
        setShowEnglishTranslation(false);
        await loadBroadcasts();
        if (successTimerRef.current) clearTimeout(successTimerRef.current);
        successTimerRef.current = setTimeout(() => setSuccessMsg(null), 6000);
      } else {
        setErrorMsg(result.error || "ब्रॉडकास्ट भेजने में समस्या आई।");
      }
    } catch (err: any) {
      console.error("Broadcast failed:", err);
      setErrorMsg(err?.message || "ब्रॉडकास्ट असफल रहा।");
    } finally {
      setIsSending(false);
    }
  };

  // Delete broadcast with instant optimistic UI update
  const handleDelete = async (id: string) => {
    if (!window.confirm("क्या आप वाकई इस ब्रॉडकास्ट नोटिफिकेशन को स्थायी रूप से हटाना चाहते हैं?")) return;

    // Optimistically remove from state so counter updates with 0ms delay
    const previous = broadcasts;
    setBroadcasts((prev) => prev.filter((b) => b.id !== id));

    const success = await deleteBroadcastNotification(id);
    if (!success) {
      // Rollback if deletion failed
      setBroadcasts(previous);
      setErrorMsg("क्लाउड से हटाने में समस्या आई। कृपया पुनः प्रयास करें।");
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
      successTimerRef.current = setTimeout(() => setErrorMsg(null), 4000);
    }
  };

  // Filtered broadcast history with comprehensive search across all title and message fields
  const filteredBroadcasts = React.useMemo(() => {
    return broadcasts.filter((b) => {
      if (historyCategoryFilter !== "all" && b.category !== historyCategoryFilter) {
        return false;
      }
      if (historySearch.trim()) {
        const query = historySearch.trim().toLowerCase();
        const t1 = (b.hindiTitle || "").toLowerCase();
        const t2 = (b.title || "").toLowerCase();
        const m1 = (b.hindiMessage || "").toLowerCase();
        const m2 = (b.message || "").toLowerCase();
        const e = (b.targetExam || "").toLowerCase();
        return t1.includes(query) || t2.includes(query) || m1.includes(query) || m2.includes(query) || e.includes(query);
      }
      return true;
    });
  }, [broadcasts, historyCategoryFilter, historySearch]);

  const activeCount = broadcasts.filter((b) => b.isActive).length;

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      
      {/* 1. Header Banner */}
      <div className="bg-gradient-to-br from-white via-[#FFF9EF] to-white dark:from-[#171923] dark:via-[#1F2330] dark:to-[#171923] rounded-3xl border border-[#E8D9C0] dark:border-[#31374A] p-5 sm:p-7 relative overflow-hidden shadow-xs">
        <div className="absolute top-0 right-0 w-80 h-80 bg-gradient-to-bl from-[#800020]/10 via-[#F47B20]/10 to-transparent rounded-bl-full pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[11px] font-black uppercase tracking-wider border border-rose-200 dark:border-rose-900/40">
              <Radio className="w-3.5 h-3.5 animate-pulse text-rose-600 dark:text-rose-400" />
              <span>Real-Time Cloud Push Studio</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight font-hindi">
              पुश नोटिफिकेशन एवं <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#800020] to-[#F47B20]">ब्रॉडकास्ट केंद्र</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium max-w-xl font-hindi leading-relaxed">
              1-क्लिक में सभी अभ्यर्थियों के फोन पर लाइव टेस्ट, परीक्षा तिथि एवं जरूरी घोषणाएं भेजें। संदेश तुरंत लॉक-स्क्रीन व इन-ऐप दोनों जगह डिलीवर होता है।
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto shrink-0">
            <div className="px-3.5 py-2 rounded-2xl bg-white/90 dark:bg-[#252A3A]/90 border border-[#E8D9C0] dark:border-[#31374A] text-center shadow-2xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">सक्रिय घोषणाएं</span>
              <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                {activeCount} Active
              </span>
            </div>

            <button
              onClick={loadBroadcasts}
              disabled={loadingHistory}
              className="px-4 py-2.5 bg-white dark:bg-[#252A3A] border border-[#E8D9C0] dark:border-[#31374A] text-slate-700 dark:text-slate-200 hover:bg-[#F7EFE2] rounded-2xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
              title="क्लाउड से रिफ्रेश करें"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? "animate-spin text-[#800020] dark:text-[#F47B20]" : ""}`} />
              <span>रीफ्रेश</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. 1-Click Fast Presets Strip */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>त्वरित 1-क्लिक टेम्पलेट्स (Instant Presets)</span>
          </div>
          <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
            क्लिक करते ही पूरा संदेश स्वतः लोड हो जाएगा
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {PRESET_TEMPLATES.map((tpl) => (
            <button
              key={tpl.name}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="p-3 bg-white dark:bg-[#1F2330] border border-[#E8D9C0] dark:border-[#31374A] hover:border-[#800020] dark:hover:border-[#F47B20] rounded-2xl text-left transition-all shadow-2xs group cursor-pointer active:scale-95 hover:shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="font-extrabold text-xs text-slate-900 dark:text-white group-hover:text-[#800020] dark:group-hover:text-[#F47B20] transition-colors truncate">
                  {tpl.name}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-1 font-hindi">
                  {tpl.hindiTitle}
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[9px] font-bold text-slate-400 group-hover:text-amber-600 dark:group-hover:text-amber-400">
                <span>{tpl.priority.toUpperCase()}</span>
                <ArrowUpRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Main Studio Grid: Smart Composer (Left) + Realistic Live Mobile Simulator (Right) */}
      <div ref={composerFormRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* COMPOSER FORM (7 COLS) */}
        <div className="lg:col-span-7 bg-white dark:bg-[#1F2330] border border-[#E8D9C0] dark:border-[#31374A] rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
          
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <h2 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#800020] dark:text-[#F47B20]" />
              <span>नया ब्रॉडकास्ट संदेश तैयार करें</span>
            </h2>

            {/* Quick Emoji Toolbar */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => insertEmoji(emoji)}
                  className="w-6 h-6 flex items-center justify-center text-xs hover:scale-125 transition-transform cursor-pointer rounded"
                  title={`${emoji} जोड़ें`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleBroadcast} className="space-y-4.5">
            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2.5 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2.5 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Hindi Title (Primary) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-hindi">
                  <span>हिंदी शीर्षक (Notification Title)</span>
                  <span className="text-rose-500 font-black">*</span>
                </label>
                <span className="text-[10px] text-slate-400 font-mono">
                  {hindiTitle.length} अक्षरों
                </span>
              </div>
              <input
                type="text"
                value={hindiTitle}
                onFocus={() => setActiveInputFocus("hindiTitle")}
                onChange={(e) => setHindiTitle(e.target.value)}
                placeholder="उदा. 🔴 RAS Prelims महा-मॉक टेस्ट लाइव है"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#FFF9EF]/60 dark:bg-[#171923] text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#800020] dark:focus:ring-[#F47B20] transition-all font-hindi"
                required
              />
            </div>

            {/* Hindi Message Body (Primary) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-hindi">
                  <span>हिंदी मुख्य संदेश (Notification Body)</span>
                  <span className="text-rose-500 font-black">*</span>
                </label>
                <span className="text-[10px] text-slate-400 font-mono">
                  {hindiMessage.length} अक्षरों
                </span>
              </div>
              <textarea
                value={hindiMessage}
                onFocus={() => setActiveInputFocus("hindiMessage")}
                onChange={(e) => setHindiMessage(e.target.value)}
                placeholder="अभ्यर्थियों के लिए विस्तृत विवरण, जरूरी नियम या निर्देश लिखें..."
                rows={3}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#FFF9EF]/60 dark:bg-[#171923] text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#800020] dark:focus:ring-[#F47B20] transition-all font-hindi leading-relaxed"
                required
              />
            </div>

            {/* Optional English Translation Accordion */}
            <div className="border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-slate-50/50 dark:bg-slate-900/30">
              <button
                type="button"
                onClick={() => setShowEnglishTranslation(!showEnglishTranslation)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100/60 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Globe className="w-3.5 h-3.5 text-blue-500" />
                  <span>अंग्रेजी अनुवाद जोड़ें (Optional English Translation)</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  {showEnglishTranslation ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </button>

              {showEnglishTranslation && (
                <div className="p-4 pt-1 space-y-3 border-t border-slate-200 dark:border-slate-800 animate-in fade-in">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCopyHindiToEnglish}
                      className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>हिंदी से स्वतः कॉपी करें</span>
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      English Title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onFocus={() => setActiveInputFocus("title")}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. RAS Prelims Mega Mock Test is Live"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171923] text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#800020]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      English Message
                    </label>
                    <textarea
                      value={message}
                      onFocus={() => setActiveInputFocus("message")}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Enter English description for bilingual students..."
                      rows={2}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171923] text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#800020]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Targeting, Category, Priority Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              
              {/* Target Exam */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <Target className="w-3 h-3 text-emerald-500" />
                  <span>लक्षित वर्ग (Audience)</span>
                </label>
                <select
                  value={targetExam}
                  onChange={(e) => setTargetExam(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171923] text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-hidden"
                >
                  <option value="all">सभी अभ्यर्थी (All Students)</option>
                  <option value="RAS">RAS / RTS</option>
                  <option value="CET">CET (12th / Grad)</option>
                  <option value="1st_Grade">1st / 2nd Grade शिक्षक</option>
                  <option value="REET">REET (Level 1 & 2)</option>
                  <option value="Police">राजस्थान पुलिस (SI/Constable)</option>
                  <option value="Patwar">पटवार / ग्रामसेवक</option>
                </select>
              </div>

              {/* Category */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <Layers className="w-3 h-3 text-blue-500" />
                  <span>श्रेणी (Category)</span>
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171923] text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-hidden"
                >
                  <option value="exam">परीक्षा सूचना (Exam)</option>
                  <option value="test">लाइव टेस्ट (Live Test)</option>
                  <option value="update">ऐप अपडेट (App Update)</option>
                  <option value="streak">अभ्यास स्ट्रीक (Streak)</option>
                  <option value="general">सामान्य (General)</option>
                </select>
              </div>

              {/* Priority */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-500" />
                  <span>प्राथमिकता (Priority)</span>
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: "normal", label: "सामान्य", color: "bg-blue-500" },
                    { id: "high", label: "उच्च", color: "bg-amber-500" },
                    { id: "urgent", label: "अति आवश्यक", color: "bg-rose-500" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPriority(p.id as any)}
                      className={`py-1.5 text-[10px] font-black rounded-lg border transition-all cursor-pointer ${
                        priority === p.id
                          ? `${p.color} text-white border-transparent shadow-xs`
                          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tap Action / Deep-Link Selector */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#800020] dark:text-[#F47B20]" />
                  <span>अधिसूचना टैप एक्शन (On-Tap Deep-Link Action)</span>
                </label>
                <span className="text-[10px] text-slate-400">टैप करने पर ऐप क्या खोले</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: "none", label: "केवल सूचना", desc: "No Action" },
                  { id: "open_tab", label: "लाइव टेस्ट स्क्रीन", desc: "Tests Tab" },
                  { id: "open_practice", label: "प्रश्न बैंक / अभ्यास", desc: "Practice Bank" },
                  { id: "open_link", label: "वेबसाइट / PDF लिंक", desc: "External URL" },
                ].map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => setActionType(act.id as any)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      actionType === act.id
                        ? "border-[#800020] dark:border-[#F47B20] bg-white dark:bg-[#171923] shadow-xs font-black"
                        : "border-slate-200 dark:border-slate-700 bg-transparent text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <div className="text-[11px] text-slate-900 dark:text-white font-bold leading-tight">
                      {act.label}
                    </div>
                    <div className="text-[9px] text-slate-400 mt-0.5 font-mono">
                      {act.desc}
                    </div>
                  </button>
                ))}
              </div>

              {actionType === "open_link" && (
                <div className="space-y-1 pt-1 animate-in fade-in">
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                    वेबसाइट या PDF का पूरा लिंक (URL):
                  </label>
                  <input
                    type="text"
                    value={actionUrl}
                    onChange={(e) => setActionUrl(e.target.value)}
                    placeholder="https://rpsc.rajasthan.gov.in या rpsc.rajasthan.gov.in"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171923] text-xs font-medium focus:outline-hidden"
                  />
                  <p className="text-[10px] text-slate-400">
                    यदि https:// नहीं लिखा है तो सिस्टम स्वतः सुरक्षित https:// जोड़ देगा।
                  </p>
                </div>
              )}
            </div>

            {/* Broadcast CTA Submit Button */}
            <button
              type="submit"
              disabled={isSending}
              className="w-full py-3.5 bg-gradient-to-r from-[#800020] via-[#5E0017] to-[#F47B20] hover:brightness-110 text-white rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2.5 shadow-md shadow-rose-900/20 transition-all cursor-pointer active:scale-98 disabled:opacity-50"
            >
              {isSending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>क्लाउड पर भेजा जा रहा है...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>तुरंत सभी अभ्यर्थियों को ब्रॉडकास्ट करें (Send to All Students)</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* REALISTIC LIVE MOBILE SIMULATOR (5 COLS) */}
        <div className="lg:col-span-5 space-y-4 sticky top-6">
          <div className="bg-white dark:bg-[#1F2330] border border-[#E8D9C0] dark:border-[#31374A] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-amber-500" />
                <span>लाइव मोबाइल स्क्रीन सिमुलेटर (Preview)</span>
              </h3>

              {/* Mode Switcher */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPreviewMode("system")}
                  className={`px-2.5 py-1 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                    previewMode === "system"
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-white"
                  }`}
                >
                  Status Bar Push
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("inapp")}
                  className={`px-2.5 py-1 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                    previewMode === "inapp"
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-white"
                  }`}
                >
                  In-App Card
                </button>
              </div>
            </div>

            {/* Mobile Simulator Frame */}
            <div className="rounded-3xl border-4 border-slate-800 dark:border-slate-700 bg-slate-900 p-2 shadow-xl max-w-sm mx-auto">
              {/* Speaker / Notch bar */}
              <div className="w-16 h-3 bg-slate-800 rounded-full mx-auto mb-2 opacity-60" />

              {/* Screen Area */}
              <div className="rounded-2xl bg-gradient-to-b from-slate-100 to-slate-200 dark:from-[#13151D] dark:to-[#171923] p-3 min-h-[320px] flex flex-col justify-start space-y-3">
                
                {/* Status Bar */}
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-500 px-1">
                  <span>10:30 AM</span>
                  <div className="flex items-center gap-1.5">
                    <span>5G</span>
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />
                  </div>
                </div>

                {previewMode === "system" ? (
                  /* Mode A: Android System Push Banner Mockup */
                  <div className="rounded-2xl bg-white/95 dark:bg-[#1E2230]/95 backdrop-blur-md p-3.5 border border-slate-200/80 dark:border-slate-700/80 shadow-md space-y-2 animate-in fade-in">
                    <div className="flex items-center justify-between text-[10px]">
                      <div className="flex items-center gap-1.5">
                        <div className="w-4 h-4 rounded-full bg-[#800020] text-white flex items-center justify-center text-[8px] font-black">
                          D
                        </div>
                        <span className="font-extrabold text-slate-800 dark:text-slate-200">
                          दिशा 20-20 PYQ
                        </span>
                        <span className="text-slate-400">• अभी</span>
                      </div>
                      <span className={`px-1.5 py-0.2 rounded text-[8px] font-black uppercase ${
                        priority === "urgent" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"
                      }`}>
                        {priority}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <h4 className="text-xs font-black text-slate-900 dark:text-white leading-snug font-hindi">
                        {hindiTitle || title || "शीर्षक यहाँ दिखाई देगा"}
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed font-hindi line-clamp-3">
                        {hindiMessage || message || "आपका विस्तृत संदेश अभ्यर्थी के फोन पर इस तरह प्रदर्शित होगा..."}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[9px] font-bold">
                      <span className="text-slate-400">
                        लक्ष्य: {targetExam === "all" ? "सभी छात्र" : targetExam}
                      </span>
                      {actionType !== "none" && (
                        <span className="text-[#800020] dark:text-[#F47B20] flex items-center gap-1 font-extrabold">
                          <span>टैप कर खोलें</span>
                          <ArrowUpRight className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Mode B: In-App Notification Drawer Card */
                  <div className="rounded-2xl bg-white dark:bg-[#1F2330] p-3.5 border border-[#E8D9C0] dark:border-[#31374A] shadow-sm space-y-2 animate-in fade-in">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#800020]/10 dark:bg-[#F47B20]/15 text-[#800020] dark:text-[#F47B20] flex items-center justify-center shrink-0">
                        <Bell className="w-4 h-4" />
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 uppercase">
                            {category}
                          </span>
                          <span className="text-[9px] text-slate-400">अभी</span>
                        </div>
                        <h4 className="text-xs font-black text-slate-900 dark:text-white font-hindi">
                          {hindiTitle || title || "सूचना का शीर्षक"}
                        </h4>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 font-hindi leading-snug">
                          {hindiMessage || message || "संदेश का विवरण..."}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Decorative App UI skeleton underneath */}
                <div className="opacity-30 space-y-2 pt-4">
                  <div className="w-full h-8 bg-slate-300 dark:bg-slate-800 rounded-xl" />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-14 bg-slate-300 dark:bg-slate-800 rounded-xl" />
                    <div className="h-14 bg-slate-300 dark:bg-slate-800 rounded-xl" />
                  </div>
                </div>

              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center font-medium">
              यह सिमुलेटर दिखाता है कि छात्र के मोबाइल पर यह नोटिफिकेशन कैसा दिखाई देगा।
            </p>
          </div>
        </div>

      </div>

      {/* 4. Active Broadcasts Control Center (History, Filter, Reuse, Delete) */}
      <div className="bg-white dark:bg-[#1F2330] border border-[#E8D9C0] dark:border-[#31374A] rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-500" />
              <span>सक्रिय ब्रॉडकास्ट नियंत्रण केंद्र (Active Broadcasts Ledger)</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium font-hindi">
              क्लाउड में सुरक्षित सभी ब्रॉडकास्ट संदेश — यहाँ से आप किसी भी पूर्व संदेश को 1-क्लिक में पुनः भेज या हटा सकते हैं।
            </p>
          </div>

          <span className="text-xs font-mono font-black text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full self-start sm:self-auto">
            कुल: {broadcasts.length} ब्रॉडकास्ट
          </span>
        </div>

        {/* Search & Category Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="शीर्षक, संदेश या परीक्षा द्वारा खोजें..."
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-hidden font-hindi"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {[
              { id: "all", label: "सभी" },
              { id: "test", label: "लाइव टेस्ट" },
              { id: "exam", label: "परीक्षा" },
              { id: "streak", label: "स्ट्रीक" },
              { id: "update", label: "अपडेट" },
              { id: "general", label: "सामान्य" },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setHistoryCategoryFilter(cat.id as any)}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  historyCategoryFilter === cat.id
                    ? "bg-[#800020] dark:bg-[#F47B20] text-white shadow-2xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* History List */}
        {loadingHistory ? (
          <div className="py-14 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 text-[#800020] animate-spin" />
            <span className="text-xs text-slate-400 font-bold">क्लाउड से डेटा लोड हो रहा है...</span>
          </div>
        ) : filteredBroadcasts.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <Megaphone className="w-6 h-6" />
            </div>
            <h4 className="text-xs font-black text-slate-700 dark:text-slate-300">
              कोई ब्रॉडकास्ट संदेश नहीं मिला
            </h4>
            <p className="text-[11px] text-slate-400">
              {historySearch
                ? "खोजे गए शब्दों के अनुसार कोई परिणाम नहीं मिला।"
                : historyCategoryFilter !== "all"
                ? `चयनित श्रेणी ('${historyCategoryFilter}') में कोई ब्रॉडकास्ट नहीं मिला।`
                : "अभी तक कोई ब्रॉडकास्ट जारी नहीं किया गया है। ऊपर दिए गए फॉर्म से नया संदेश भेजें।"}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredBroadcasts.map((b) => {
              const urlCheck = b.actionUrl ? normalizeAndValidateHttpUrl(b.actionUrl) : null;
              const safeUrl = urlCheck && urlCheck.valid ? urlCheck.normalized : null;

              return (
                <div key={b.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 group hover:bg-slate-50/50 dark:hover:bg-slate-800/30 rounded-2xl px-3 transition-colors">
                  
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                        b.priority === "urgent" 
                          ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                          : b.priority === "high"
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                      }`}>
                        {b.category} • {b.priority}
                      </span>

                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-bold">
                        लक्ष्य: {b.targetExam === "all" ? "सभी अभ्यर्थी" : b.targetExam}
                      </span>

                      <span className="text-[10px] font-bold text-slate-400">
                        {new Date(b.createdAt).toLocaleString("hi-IN", { dateStyle: "short", timeStyle: "short" })}
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-slate-900 dark:text-white font-hindi">
                      {b.hindiTitle || b.title}
                    </h4>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 font-hindi leading-relaxed max-w-3xl">
                      {b.hindiMessage || b.message}
                    </p>

                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 hover:underline font-mono"
                      >
                        <span>{safeUrl}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
                    
                    {/* Reuse / Load in Composer button */}
                    <button
                      type="button"
                      onClick={() => handleReuseBroadcast(b)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#800020]/10 hover:text-[#800020] dark:hover:text-[#F47B20] text-slate-700 dark:text-slate-300 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-2xs"
                      title="इस संदेश को वापस फॉर्म में लोड करें"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>पुनः उपयोग (Reuse)</span>
                    </button>

                    {/* Delivery Status Badge */}
                    <span className="text-[10px] font-bold px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      <span>डिलीवर हुआ</span>
                    </span>

                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={() => handleDelete(b.id)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors cursor-pointer"
                      title="क्लाउड से हटाएं"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                  </div>

                </div>
              );
            })}
          </div>
        )}

      </div>

    </div>
  );
};

export default AdminNotificationBroadcastSection;
