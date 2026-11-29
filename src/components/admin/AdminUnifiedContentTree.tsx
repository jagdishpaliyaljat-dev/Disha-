import * as React from "react";
import {
  ChevronRight,
  ChevronDown,
  FolderOpen,
  BookOpen,
  Layers,
  ArrowUp,
  ArrowDown,
  PlusCircle,
  Search,
  CheckCircle2,
  FileQuestion,
} from "lucide-react";
import { Subject, Chapter, Topic, Question, UserQuestionsStore } from "../../types";
import {
  getSubjectDisplayName,
  getChapterDisplayName,
} from "../../utils/curriculumUtils";

interface AdminUnifiedContentTreeProps {
  subjects: Subject[];
  chapters: Chapter[];
  questionsStore?: UserQuestionsStore;
  onShowAddChapter?: (subjectId?: string) => void;
  onShowAddTopic?: (subjectId?: string, chapterId?: string) => void;
  onShowAddQuestions?: (chapterId?: string, topicId?: string, subjectId?: string) => void;
  onShowManageQuestions?: (chapterId?: string, topicId?: string) => void;
}

const ORDER_STORAGE_KEY = "disha_custom_syllabus_order_v1";

interface CustomOrderMap {
  subjects: string[];
  chapters: Record<string, string[]>;
  topics: Record<string, string[]>;
}

function loadCustomOrder(): CustomOrderMap {
  try {
    const raw = localStorage.getItem(ORDER_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { subjects: [], chapters: {}, topics: {} };
}

function sortByOrder<T extends { id: string }>(items: T[], orderIds?: string[]): T[] {
  if (!orderIds || orderIds.length === 0) return items;
  const indexMap = new Map(orderIds.map((id, idx) => [id, idx]));
  return [...items].sort((a, b) => {
    const ia = indexMap.has(a.id) ? indexMap.get(a.id)! : Number.MAX_SAFE_INTEGER;
    const ib = indexMap.has(b.id) ? indexMap.get(b.id)! : Number.MAX_SAFE_INTEGER;
    return ia - ib;
  });
}

function moveItemInIds(ids: string[], id: string, direction: "up" | "down"): string[] {
  const idx = ids.indexOf(id);
  if (idx === -1) return ids;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= ids.length) return ids;
  const next = [...ids];
  [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
  return next;
}

export const AdminUnifiedContentTree: React.FC<AdminUnifiedContentTreeProps> = ({
  subjects,
  chapters,
  onShowAddChapter,
  onShowAddTopic,
  onShowAddQuestions,
  onShowManageQuestions,
}) => {
  const [orderMap, setOrderMap] = React.useState<CustomOrderMap>(loadCustomOrder);
  const [expandedSubjects, setExpandedSubjects] = React.useState<Record<string, boolean>>({});
  const [expandedChapters, setExpandedChapters] = React.useState<Record<string, boolean>>({});
  const [selectedTopic, setSelectedTopic] = React.useState<{
    subjectId: string;
    chapterId: string;
    topic: Topic;
  } | null>(null);
  const [questionSearch, setQuestionSearch] = React.useState("");

  const persistOrder = (next: CustomOrderMap) => {
    setOrderMap(next);
    try {
      localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const orderedSubjects = React.useMemo(
    () => sortByOrder(subjects, orderMap.subjects),
    [subjects, orderMap.subjects]
  );

  const handleMoveSubject = (subjectId: string, dir: "up" | "down", e: React.MouseEvent) => {
    e.stopPropagation();
    const currentIds = orderedSubjects.map((s) => s.id);
    const nextIds = moveItemInIds(currentIds, subjectId, dir);
    persistOrder({ ...orderMap, subjects: nextIds });
  };

  const handleMoveChapter = (
    subjectId: string,
    chapterList: Chapter[],
    chapterId: string,
    dir: "up" | "down",
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const currentIds = chapterList.map((c) => c.id);
    const nextIds = moveItemInIds(currentIds, chapterId, dir);
    persistOrder({
      ...orderMap,
      chapters: { ...orderMap.chapters, [subjectId]: nextIds },
    });
  };

  const handleMoveTopic = (
    chapterId: string,
    topicList: Topic[],
    topicId: string,
    dir: "up" | "down",
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const currentIds = topicList.map((t) => t.id);
    const nextIds = moveItemInIds(currentIds, topicId, dir);
    persistOrder({
      ...orderMap,
      topics: { ...orderMap.topics, [chapterId]: nextIds },
    });
  };

  const filteredQuestions = React.useMemo(() => {
    if (!selectedTopic) return [];
    const qs: Question[] = selectedTopic.topic.questions || [];
    const q = questionSearch.trim().toLowerCase();
    if (!q) return qs;
    return qs.filter(
      (item) =>
        (item.question || "").toLowerCase().includes(q) ||
        ((item as any).questionHi || item.question || item.text || "").toLowerCase().includes(q)
    );
  }, [selectedTopic, questionSearch]);

  return (
    <div className="bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] overflow-hidden shadow-xs">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#31275E] bg-[#F8F6FF] dark:bg-[#130E26] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#7045D8]" />
            <span>Unified Syllabus Tree &amp; Custom Ordering</span>
          </h3>
          <p className="text-[11px] text-slate-500">
            Subject → Chapter → Topic ek hi screen par manage karein aur ↑ ↓ se syllabus order set karein
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
        {/* Left Tree */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#31275E] p-3 space-y-1.5 max-h-[540px] overflow-y-auto">
          {orderedSubjects.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">Koi subject nahi mila.</p>
          ) : (
            orderedSubjects.map((sub, sIdx) => {
              const isSubOpen = !!expandedSubjects[sub.id];
              const subChapters = sortByOrder(
                chapters.filter((c) => c.subjectId === sub.id),
                orderMap.chapters[sub.id]
              );

              return (
                <div key={sub.id} className="rounded-xl border border-slate-200/80 dark:border-[#31275E] overflow-hidden">
                  <div
                    onClick={() =>
                      setExpandedSubjects((prev) => ({ ...prev, [sub.id]: !prev[sub.id] }))
                    }
                    className="px-2.5 py-2 bg-slate-50 dark:bg-[#130E26] flex items-center justify-between gap-1 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#241D48]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isSubOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#7045D8] shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <BookOpen className="w-3.5 h-3.5 text-[#7045D8] shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {getSubjectDisplayName(sub)}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        ({subChapters.length})
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={sIdx === 0}
                        onClick={(e) => handleMoveSubject(sub.id, "up", e)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#31275E] disabled:opacity-30 cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={sIdx === orderedSubjects.length - 1}
                        onClick={(e) => handleMoveSubject(sub.id, "down", e)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#31275E] disabled:opacity-30 cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      {onShowAddChapter && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onShowAddChapter(sub.id);
                          }}
                          className="p-1 rounded text-[#7045D8] hover:bg-[#7045D8]/10 cursor-pointer"
                          title="Add Chapter"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isSubOpen && (
                    <div className="p-1.5 space-y-1 bg-white dark:bg-[#1B1536]">
                      {subChapters.length === 0 ? (
                        <p className="text-[11px] text-slate-400 px-3 py-1.5">No chapters</p>
                      ) : (
                        subChapters.map((ch, cIdx) => {
                          const isChOpen = !!expandedChapters[ch.id];
                          const chTopics = sortByOrder(
                            ch.topics || [],
                            orderMap.topics[ch.id]
                          );

                          return (
                            <div key={ch.id} className="pl-2">
                              <div
                                onClick={() =>
                                  setExpandedChapters((prev) => ({
                                    ...prev,
                                    [ch.id]: !prev[ch.id],
                                  }))
                                }
                                className="px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#241D48]/60"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {isChOpen ? (
                                    <ChevronDown className="w-3 h-3 text-[#7045D8] shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                                  )}
                                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                                    {getChapterDisplayName(ch)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={cIdx === 0}
                                    onClick={(e) =>
                                      handleMoveChapter(sub.id, subChapters, ch.id, "up", e)
                                    }
                                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-[#31275E] disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={cIdx === subChapters.length - 1}
                                    onClick={(e) =>
                                      handleMoveChapter(sub.id, subChapters, ch.id, "down", e)
                                    }
                                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-[#31275E] disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                  {onShowAddTopic && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onShowAddTopic(sub.id, ch.id);
                                      }}
                                      className="p-0.5 rounded text-[#7045D8] hover:bg-[#7045D8]/10 cursor-pointer"
                                      title="Add Topic"
                                    >
                                      <PlusCircle className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isChOpen && (
                                <div className="pl-5 space-y-0.5 mt-0.5">
                                  {chTopics.map((tp, tIdx) => {
                                    const isSelected = selectedTopic?.topic.id === tp.id;
                                    return (
                                      <div
                                        key={tp.id}
                                        onClick={() =>
                                          setSelectedTopic({
                                            subjectId: sub.id,
                                            chapterId: ch.id,
                                            topic: tp,
                                          })
                                        }
                                        className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 cursor-pointer text-[11px] ${
                                          isSelected
                                            ? "bg-[#7045D8] text-white font-bold"
                                            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#241D48]"
                                        }`}
                                      >
                                        <span className="truncate">
                                          {tp.title} ({(tp.questions || []).length})
                                        </span>
                                        <div className="flex items-center gap-0.5 shrink-0">
                                          <button
                                            type="button"
                                            disabled={tIdx === 0}
                                            onClick={(e) =>
                                              handleMoveTopic(ch.id, chTopics, tp.id, "up", e)
                                            }
                                            className="p-0.5 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer"
                                          >
                                            <ArrowUp className="w-2.5 h-2.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={tIdx === chTopics.length - 1}
                                            onClick={(e) =>
                                              handleMoveTopic(ch.id, chTopics, tp.id, "down", e)
                                            }
                                            className="p-0.5 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer"
                                          >
                                            <ArrowDown className="w-2.5 h-2.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right Questions Panel */}
        <div className="lg:col-span-7 p-4 flex flex-col">
          {!selectedTopic ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-slate-400">
              <FileQuestion className="w-8 h-8 mb-2 text-[#7045D8]/50" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Left tree se koi Topic select karein
              </p>
              <p className="text-[11px] mt-1">
                Us topic ke saare questions yahin dikhenge aur aap ↑ ↓ se order bhi set kar sakte hain
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#31275E]">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {selectedTopic.topic.title}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {(selectedTopic.topic.questions || []).length} Questions
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {onShowAddQuestions && (
                    <button
                      type="button"
                      onClick={() =>
                        onShowAddQuestions(
                          selectedTopic.chapterId,
                          selectedTopic.topic.id,
                          selectedTopic.subjectId
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#7045D8] hover:bg-[#5B32BF] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Add Question</span>
                    </button>
                  )}
                  {onShowManageQuestions && (
                    <button
                      type="button"
                      onClick={() =>
                        onShowManageQuestions(
                          selectedTopic.chapterId,
                          selectedTopic.topic.id
                        )
                      }
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#241D48] cursor-pointer"
                    >
                      Manage All
                    </button>
                  )}
                </div>
              </div>

              <div className="my-3 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={questionSearch}
                  onChange={(e) => setQuestionSearch(e.target.value)}
                  placeholder="Search questions in this topic..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 max-h-[390px]">
                {filteredQuestions.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Is topic mein koi question nahi mila.
                  </p>
                ) : (
                  filteredQuestions.map((q, idx) => (
                    <div
                      key={q.id || idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Q{idx + 1}. {(q as any).questionHi || q.question || q.text || "Question"}
                        </span>
                      </div>
                      {q.explanation && (
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">Explanation available</span>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
