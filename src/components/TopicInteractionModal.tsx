import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  X, Sparkles, BookOpen, Play, CheckCircle2, Award, FileText, 
  Layers, ChevronRight, HelpCircle, Flame, ArrowRight, Timer, Target 
} from "lucide-react";
import { Topic, Chapter, Question } from "../types";
import { getLocalMCQsByTopic } from "../utils/localDatabaseEngine";

interface TopicInteractionModalProps {
  isOpen: boolean;
  topic: Topic | null;
  activeChapter: Chapter | null;
  onClose: () => void;
  onStartPractice: (isTestMode?: boolean) => void;
}

export const TopicInteractionModal: React.FC<TopicInteractionModalProps> = ({
  isOpen,
  topic,
  activeChapter,
  onClose,
  onStartPractice,
}) => {
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionCount, setQuestionCount] = useState<number>(0);

  useEffect(() => {
    let isMounted = true;
    async function checkCount() {
      if (!topic) return;
      if (Array.isArray(topic.questions) && topic.questions.length > 0) {
        if (isMounted) setQuestionCount(topic.questions.length);
        return;
      }
      try {
        const mcqs = await getLocalMCQsByTopic(topic.id);
        if (mcqs && mcqs.length > 0) {
          if (isMounted) setQuestionCount(mcqs.length);
          return;
        }
        const { fetchTopicQuestionsOnDemand } = await import("../utils/questionsStorage");
        const onDemand = await fetchTopicQuestionsOnDemand(topic.id);
        if (isMounted) {
          setQuestionCount(onDemand ? onDemand.length : 0);
        }
      } catch {
        if (isMounted) setQuestionCount(0);
      }
    }
    if (isOpen && topic) {
      checkCount();
    }
    return () => {
      isMounted = false;
    };
  }, [isOpen, topic]);

  if (!isOpen || !topic) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#130E26]/70 backdrop-blur-sm animate-in fade-in">
        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 20 }}
          className="w-full max-w-lg bg-[#F8FAFC] dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="relative p-6 sm:p-7 bg-[#7045D8] text-white">
            <div className="flex items-center justify-between mb-3.5 relative z-10">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-500">
                {activeChapter?.title || "Topic Interaction"}
              </span>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-all cursor-pointer active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 relative z-10">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight font-hindi leading-snug">
                {topic.title || topic.hindiTitle}
              </h2>
              {topic.hindiTitle && topic.title && topic.hindiTitle !== topic.title && (
                <p className="text-xs text-white/80 font-medium font-hindi">
                  {topic.hindiTitle}
                </p>
              )}
            </div>
          </div>

          {/* Body Content */}
          <div className="p-6 sm:p-7 space-y-5 overflow-y-auto flex-1">
            {/* Stats Overview */}
            <div className="grid grid-cols-2 gap-3.5">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#241D48] border border-slate-200 dark:border-[#31275E] flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#7045D8] text-white flex items-center justify-center shrink-0">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Available</p>
                  <p className="text-base font-black text-slate-900 dark:text-slate-50 tabular-nums">{questionCount} MCQs</p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#241D48] border border-slate-200 dark:border-[#31275E] flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#7045D8] text-white flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Weightage</p>
                  <p className="text-base font-black text-slate-900 dark:text-slate-50">High Yield</p>
                </div>
              </div>
            </div>

            {/* Quick Notes / Summary Section */}
            <div className="p-5 rounded-2xl bg-slate-100/70 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#7045D8] dark:text-[#A78BFA]">
                <Sparkles className="w-4 h-4 text-[#7045D8]" />
                <span>Topic Overview & Key Objectives</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-hindi">
                {topic.introText || topic.seoDescription || `Master all core concepts, important previous year questions, and high-yield facts for ${topic.title || "this topic"}. Practice active recall and test your preparation level.`}
              </p>
            </div>

            {/* Action Buttons: 2 High-Affordance Direct Action Cards (Practice vs Live Test) */}
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Practice Mode (Instant Answers & Explanations) */}
                <button
                  type="button"
                  data-testid="modal-practice-mode-btn"
                  onClick={() => {
                    onClose();
                    onStartPractice(false);
                  }}
                  className="group w-full min-h-[96px] p-4 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white border-b-4 border-emerald-800/70 active:border-b-0 active:translate-y-0.5 shadow-md shadow-emerald-600/20 flex flex-col justify-between gap-2.5 transition-all cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-black text-sm text-white block leading-tight">Practice Mode</span>
                      <span className="text-[10px] text-emerald-100 font-semibold">
                        तुरंत सही उत्तर व व्याख्या
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/15 w-full">
                    <span className="text-[10px] font-bold text-emerald-50/90">No Negative</span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-emerald-800 text-[11px] font-black group-hover:scale-105 transition-transform">
                      <Play className="w-3 h-3 fill-current" />
                      <span>शुरू करें</span>
                    </span>
                  </div>
                </button>

                {/* 2. Test Mode (Timed Exam with Final Score & Rank) */}
                <button
                  type="button"
                  data-testid="modal-test-mode-btn"
                  onClick={() => {
                    onClose();
                    onStartPractice(true);
                  }}
                  className="group w-full min-h-[96px] p-4 rounded-2xl bg-gradient-to-br from-[#7045D8] to-[#4F29AC] hover:from-[#7C52E2] hover:to-[#5B32BF] text-white border-b-4 border-[#381B7E] active:border-b-0 active:translate-y-0.5 shadow-md shadow-[#7045D8]/25 flex flex-col justify-between gap-2.5 transition-all cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0">
                      <Timer className="w-4 h-4 text-amber-300" />
                    </div>
                    <div>
                      <span className="font-black text-sm text-white block leading-tight">Live Test Mode</span>
                      <span className="text-[10px] text-purple-100 font-semibold">
                        टाइमर + 1/3 नेगेटिव मार्किंग
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/15 w-full">
                    <span className="text-[10px] font-bold text-amber-200">Exam Timer</span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-[#4F29AC] text-[11px] font-black group-hover:scale-105 transition-transform">
                      <span>टेस्ट दें</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </button>
              </div>

              <button
                onClick={onClose}
                className="w-full py-2 px-4 rounded-xl bg-slate-100/80 dark:bg-[#241D48]/60 hover:bg-slate-200/60 dark:hover:bg-[#31275E] text-slate-600 dark:text-slate-400 font-semibold text-xs border border-slate-200 dark:border-[#31275E] transition-all duration-150 active:scale-95 cursor-pointer text-center"
              >
                Back to Chapters
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
