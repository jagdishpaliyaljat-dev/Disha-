import React, { useState } from "react";
import {
  Save,
  Shield,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  HelpCircle,
  Clock,
  BookOpen,
  Bookmark,
  History,
  Check,
  Zap,
} from "lucide-react";
import { FreePlanConfig } from "../../../types/planManagement";
import { triggerHaptic, playClickSound } from "../../../utils/audioFeedback";

interface FreePlanEditorTabProps {
  config: FreePlanConfig;
  onSave: (config: FreePlanConfig) => Promise<boolean>;
}

const ALL_DISHA_FEATURE_OPTIONS = [
  { key: "pyq_practice", label: "PYQ प्रश्न अभ्यास (PYQ Vault)" },
  { key: "mcq_practice", label: "MCQ सामान्य अभ्यास (MCQ Sessions)" },
  { key: "topic_tests", label: "टॉपिक-वाइज़ टेस्ट पेपर्स" },
  { key: "chapter_tests", label: "अध्याय-वाइज़ टेस्ट पेपर्स" },
  { key: "subject_tests", label: "सब्जेक्ट-वाइज़ टेस्ट्स" },
  { key: "mock_tests", label: "RPSC व RSMSSB लाइव मॉक टेस्ट" },
  { key: "full_length_tests", label: "फुल-लेंथ परीक्षा सिमुलेटर" },
  { key: "mistake_bank", label: "मिस्टेक बैंक रिवीज़न" },
  { key: "bookmarks", label: "बुकमार्क्स (सहेजे गए प्रश्न)" },
  { key: "revision_tracker", label: "स्मार्ट रिवीज़न ट्रैकर" },
  { key: "test_history", label: "टेस्ट इतिहास व पिछले परिणाम" },
  { key: "performance_analytics", label: "परफॉर्मेंस एनालिटिक्स व हीटमैप" },
  { key: "leaderboard", label: "साप्ताहिक व सत्र लीडरबोर्ड" },
  { key: "live_battle", label: "1v1 लाइव क्विज़ मुकाबला" },
  { key: "custom_test", label: "कस्टम स्मार्ट टेस्ट क्रिएटर" },
  { key: "omr_scanner", label: "स्मार्ट OMR शीट स्कैनर" },
  { key: "pyq_solutions", label: "विस्तृत प्रश्न हल व शॉर्ट ट्रिक्स" },
  { key: "state_merit_rank", label: "All-Rajasthan मेरिट रैंकिंग" },
  { key: "pdf_export", label: "PDF टेस्ट पेपर डाउनलोड" },
  { key: "ad_free", label: "विज्ञापन-मुक्त अनुभव" },
];

export const FreePlanEditorTab: React.FC<FreePlanEditorTabProps> = ({
  config,
  onSave,
}) => {
  const [formData, setFormData] = useState<FreePlanConfig>(() => ({ ...config }));
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleToggleAccessibleFeature = (key: string) => {
    triggerHaptic("light");
    const currentList = formData.accessibleFeatures || [];
    const exists = currentList.includes(key);
    const updated = exists ? currentList.filter((k) => k !== key) : [...currentList, key];
    setFormData({ ...formData, accessibleFeatures: updated });
  };

  const handleToggleUnlimitedFeature = (key: string) => {
    triggerHaptic("light");
    const limits = { ...(formData.featureLimits || {}) };
    const currentUnlimited = Boolean(limits[key]?.unlimited);
    limits[key] = { ...limits[key], unlimited: !currentUnlimited };
    setFormData({ ...formData, featureLimits: limits });
  };

  const handleSave = async () => {
    triggerHaptic("medium");
    playClickSound();
    setIsSaving(true);
    setSavedSuccess(false);

    const success = await onSave(formData);
    setIsSaving(false);
    if (success) {
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner / Info Card */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-blue-500/10 via-indigo-500/5 to-transparent border border-blue-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-white">
              समर्पित मुफ़्त प्लान नियंत्रण (Dedicated Free Tier Control)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              प्रत्येक नए छात्र को यह मुफ़्त प्लान स्वतः सौंपा जाता है। यहाँ से मुफ़्त सीमाएँ और अनुमत फ़ीचर्स नियंत्रित करें।
            </p>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={isSaving}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/20 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50 shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? "सहेज रहे हैं..." : "मुफ़्त प्लान सेटिंग्स सहेजें"}</span>
        </button>
      </div>

      {savedSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-bold animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>मुफ़्त प्लान की सेटिंग्स Supabase Cloud पर सफलतापूर्वक सुरक्षित हो गईं!</span>
        </div>
      )}

      {/* Grid of Limits */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Daily & Monthly Question Limits */}
        <div className="p-5 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">प्रश्न सीमा (Questions Cap)</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">दैनिक व मासिक प्रश्न अभ्यास सीमा</p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">दैनिक प्रश्न (Daily)</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.questionLimitDaily === null}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        questionLimitDaily: e.target.checked ? null : 30,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600"
                  />
                  <span>असीमित (Unlimited)</span>
                </label>
              </div>
              {formData.questionLimitDaily !== null ? (
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={formData.questionLimitDaily}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      questionLimitDaily: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-800 dark:text-white"
                />
              ) : (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  ✓ असीमित दैनिक प्रश्न (No Daily Cap)
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">मासिक प्रश्न (Monthly)</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.questionLimitMonthly === null}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        questionLimitMonthly: e.target.checked ? null : 600,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600"
                  />
                  <span>असीमित (Unlimited)</span>
                </label>
              </div>
              {formData.questionLimitMonthly !== null ? (
                <input
                  type="number"
                  min="10"
                  max="50000"
                  value={formData.questionLimitMonthly}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      questionLimitMonthly: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-800 dark:text-white"
                />
              ) : (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  ✓ असीमित मासिक प्रश्न (No Monthly Cap)
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mock Test Limits */}
        <div className="p-5 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">मॉक टेस्ट सीमा (Mock Tests)</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">मुफ़्त छात्र कितने टेस्ट दे सकते हैं</p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">दैनिक मॉक टेस्ट (Daily)</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.mockTestLimitDaily === null}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        mockTestLimitDaily: e.target.checked ? null : 1,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600"
                  />
                  <span>असीमित</span>
                </label>
              </div>
              {formData.mockTestLimitDaily !== null ? (
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={formData.mockTestLimitDaily}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      mockTestLimitDaily: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-800 dark:text-white"
                />
              ) : (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  ✓ असीमित दैनिक टेस्ट्स
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">मासिक मॉक टेस्ट (Monthly)</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.mockTestLimitMonthly === null}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        mockTestLimitMonthly: e.target.checked ? null : 5,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600"
                  />
                  <span>असीमित</span>
                </label>
              </div>
              {formData.mockTestLimitMonthly !== null ? (
                <input
                  type="number"
                  min="0"
                  max="200"
                  value={formData.mockTestLimitMonthly}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      mockTestLimitMonthly: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-800 dark:text-white"
                />
              ) : (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  ✓ असीमित मासिक टेस्ट्स
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bookmarks & Test History Retention */}
        <div className="p-5 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Bookmark className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">बुकमार्क्स व टेस्ट इतिहास</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">डेटा रिटेंशन व सेव करने की सीमा</p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">अधिकतम बुकमार्क (Max Bookmarks)</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.bookmarksMax === null}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        bookmarksMax: e.target.checked ? null : 50,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600"
                  />
                  <span>असीमित</span>
                </label>
              </div>
              {formData.bookmarksMax !== null ? (
                <input
                  type="number"
                  min="5"
                  max="5000"
                  value={formData.bookmarksMax}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      bookmarksMax: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-800 dark:text-white"
                />
              ) : (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  ✓ असीमित बुकमार्क्स
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">टेस्ट इतिहास रिटेंशन (दिन)</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.testHistoryRetentionDays === null}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        testHistoryRetentionDays: e.target.checked ? null : 14,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600"
                  />
                  <span>आजीवन (Lifetime)</span>
                </label>
              </div>
              {formData.testHistoryRetentionDays !== null ? (
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={formData.testHistoryRetentionDays}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      testHistoryRetentionDays: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-800 dark:text-white"
                />
              ) : (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  ✓ आजीवन सुरक्षित (Permanent Retention)
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Accessible Features Checklist */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white">
              मुफ़्त प्लान में सुलभ फ़ीचर्स (Accessible Features for Free Students)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              जिन फ़ीचर्स पर टिक लगा है, वे मुफ़्त छात्रों के लिए उपलब्ध रहेंगे।
            </p>
          </div>
          <span className="text-xs font-bold text-violet-600 dark:text-violet-400 bg-violet-500/10 px-3 py-1 rounded-full">
            {formData.accessibleFeatures?.length || 0} / {ALL_DISHA_FEATURE_OPTIONS.length} अनुमत
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ALL_DISHA_FEATURE_OPTIONS.map((f) => {
            const isAccessible = (formData.accessibleFeatures || []).includes(f.key);
            const isUnlimited = Boolean(formData.featureLimits?.[f.key]?.unlimited);

            return (
              <div
                key={f.key}
                className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
                  isAccessible
                    ? "bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/10"
                    : "bg-slate-100/50 dark:bg-white/[0.01] border-dashed border-slate-200 dark:border-white/5 opacity-60"
                }`}
              >
                <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={isAccessible}
                    onChange={() => handleToggleAccessibleFeature(f.key)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                    {f.label}
                  </span>
                </label>

                {isAccessible && (
                  <button
                    type="button"
                    onClick={() => handleToggleUnlimitedFeature(f.key)}
                    className={`ml-2 px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                      isUnlimited
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400"
                    }`}
                    title="Toggle unlimited free access"
                  >
                    {isUnlimited ? "∞ Unlimited" : "सीमित"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
