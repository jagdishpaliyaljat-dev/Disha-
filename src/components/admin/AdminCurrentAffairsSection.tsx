import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  FolderPlus,
  Newspaper,
  Plus,
  Trash2,
} from "lucide-react";
import {
  CAChapter,
  CAMcq,
  CASubTopic,
  CATopic,
  createCAMcq,
  deleteCAChapter,
  deleteCAMcq,
  deleteCASubTopic,
  deleteCATopic,
  fetchCAChapters,
  fetchCAMcqs,
  fetchCASubTopics,
  fetchCATopics,
  toGoogleDrivePreviewUrl,
  upsertCAChapter,
  upsertCASubTopic,
  upsertCATopic,
} from "../../services/currentAffairsService";
import { DrivePdfViewerModal } from "../currentAffairs/DrivePdfViewerModal";
import { showAppToast } from "../../utils/adminToast";

interface AdminCurrentAffairsSectionProps {
  onBackToAdmin?: () => void;
}

export const AdminCurrentAffairsSection: React.FC<AdminCurrentAffairsSectionProps> = ({
  onBackToAdmin,
}) => {
  const [chapters, setChapters] = useState<CAChapter[]>([]);
  const [topics, setTopics] = useState<CATopic[]>([]);
  const [subTopics, setSubTopics] = useState<CASubTopic[]>([]);
  const [mcqs, setMcqs] = useState<CAMcq[]>([]);

  const [selectedChapterId, setSelectedChapterId] = useState<string>("");
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [selectedSubTopicId, setSelectedSubTopicId] = useState<string>("");

  // Chapter form
  const [chapTitle, setChapTitle] = useState("");
  const [chapMonth, setChapMonth] = useState("");
  const [chapDesc, setChapDesc] = useState("");

  // Topic form
  const [topicTitle, setTopicTitle] = useState("");
  const [topicDesc, setTopicDesc] = useState("");

  // Sub-Topic form
  const [subTitle, setSubTitle] = useState("");
  const [subSummary, setSubSummary] = useState("");
  const [subPdfUrl, setSubPdfUrl] = useState("");
  const [subPdfTitle, setSubPdfTitle] = useState("");

  // MCQ form
  const [mcqQuestion, setMcqQuestion] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctOpt, setCorrectOpt] = useState<"A" | "B" | "C" | "D">("A");
  const [explanation, setExplanation] = useState("");

  const [previewPdf, setPreviewPdf] = useState<{ open: boolean; url: string; title: string }>({
    open: false,
    url: "",
    title: "",
  });

  const loadChapters = async () => {
    try {
      const list = await fetchCAChapters(true);
      setChapters(list);
      if (list.length > 0 && !selectedChapterId) {
        setSelectedChapterId(list[0].id);
      }
    } catch {
      showAppToast("Failed to load Current Affairs chapters", "error");
    }
  };

  useEffect(() => {
    loadChapters();
  }, []);

  useEffect(() => {
    if (!selectedChapterId) {
      setTopics([]);
      setSelectedTopicId("");
      return;
    }
    fetchCATopics(selectedChapterId, true)
      .then((list) => {
        setTopics(list);
        setSelectedTopicId(list[0]?.id || "");
      })
      .catch(() => {});
  }, [selectedChapterId]);

  useEffect(() => {
    if (!selectedTopicId) {
      setSubTopics([]);
      setSelectedSubTopicId("");
      return;
    }
    fetchCASubTopics(selectedTopicId, true)
      .then((list) => {
        setSubTopics(list);
        setSelectedSubTopicId(list[0]?.id || "");
      })
      .catch(() => {});
  }, [selectedTopicId]);

  useEffect(() => {
    if (!selectedSubTopicId) {
      setMcqs([]);
      return;
    }
    fetchCAMcqs(selectedSubTopicId).then(setMcqs).catch(() => {});
  }, [selectedSubTopicId]);

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chapTitle.trim()) return;
    try {
      const created = await upsertCAChapter({
        title: chapTitle,
        month_tag: chapMonth,
        description: chapDesc,
        display_order: chapters.length,
      });
      setChapTitle("");
      setChapMonth("");
      setChapDesc("");
      await loadChapters();
      setSelectedChapterId(created.id);
      showAppToast("Chapter added", "success");
    } catch (err: any) {
      showAppToast(err?.message || "Failed to add chapter", "error");
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChapterId || !topicTitle.trim()) return;
    try {
      const created = await upsertCATopic({
        chapter_id: selectedChapterId,
        title: topicTitle,
        description: topicDesc,
        display_order: topics.length,
      });
      setTopicTitle("");
      setTopicDesc("");
      const list = await fetchCATopics(selectedChapterId, true);
      setTopics(list);
      setSelectedTopicId(created.id);
      showAppToast("Topic added", "success");
    } catch (err: any) {
      showAppToast(err?.message || "Failed to add topic", "error");
    }
  };

  const handleAddSubTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTopicId || !subTitle.trim()) return;
    if (subPdfUrl.trim() && !toGoogleDrivePreviewUrl(subPdfUrl)) {
      showAppToast("Please enter a valid Google Drive file link or ID.", "warning");
      return;
    }
    try {
      const created = await upsertCASubTopic({
        topic_id: selectedTopicId,
        title: subTitle,
        summary: subSummary,
        pdf_drive_url: subPdfUrl,
        pdf_title: subPdfTitle || subTitle,
        display_order: subTopics.length,
      });
      setSubTitle("");
      setSubSummary("");
      setSubPdfUrl("");
      setSubPdfTitle("");
      const list = await fetchCASubTopics(selectedTopicId, true);
      setSubTopics(list);
      setSelectedSubTopicId(created.id);
      showAppToast("Sub-Topic added", "success");
    } catch (err: any) {
      showAppToast(err?.message || "Failed to add sub-topic", "error");
    }
  };

  const handleAddMcq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubTopicId || !mcqQuestion.trim() || !optA.trim() || !optB.trim()) return;
    try {
      await createCAMcq({
        subtopic_id: selectedSubTopicId,
        question: mcqQuestion,
        option_a: optA,
        option_b: optB,
        option_c: optC || "-",
        option_d: optD || "-",
        correct_option: correctOpt,
        explanation,
        exam_tag: "Current Affairs",
        display_order: mcqs.length,
      });
      setMcqQuestion("");
      setOptA("");
      setOptB("");
      setOptC("");
      setOptD("");
      setExplanation("");
      const list = await fetchCAMcqs(selectedSubTopicId);
      setMcqs(list);
      showAppToast("MCQ added", "success");
    } catch (err: any) {
      showAppToast(err?.message || "Failed to add MCQ", "error");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {onBackToAdmin && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#241D48] flex items-center justify-center cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div>
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <Newspaper size={18} className="text-[#7045D8]" />
              <span>Current Affairs Manager</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chapter → Topic → Sub-Topic → MCQs &amp; In-App Google Drive PDF
            </p>
          </div>
        </div>
      </div>

      {/* 1. Chapters & Topics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chapters */}
        <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <FolderPlus size={14} /> 1. Chapters ({chapters.length})
          </h3>
          <form onSubmit={handleAddChapter} className="space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={chapTitle}
                onChange={(e) => setChapTitle(e.target.value)}
                placeholder="Chapter title (e.g. December 2026)"
                className="flex-1 px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]"
                required
              />
              <input
                type="text"
                value={chapMonth}
                onChange={(e) => setChapMonth(e.target.value)}
                placeholder="Tag (Dec 26)"
                className="w-24 px-2.5 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={chapDesc}
                onChange={(e) => setChapDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="flex-1 px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#7045D8] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </form>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {chapters.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedChapterId(c.id)}
                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs cursor-pointer ${
                  selectedChapterId === c.id
                    ? "bg-[#7045D8]/10 border-[#7045D8] font-bold"
                    : "border-slate-200 dark:border-[#31275E]"
                }`}
              >
                <span className="truncate">{c.title} {c.month_tag ? `(${c.month_tag})` : ""}</span>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await deleteCAChapter(c.id);
                    if (selectedChapterId === c.id) setSelectedChapterId("");
                    loadChapters();
                  }}
                  className="text-rose-500 p-1 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                  aria-label="Delete chapter"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Topics */}
        <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <BookOpen size={14} /> 2. Topics ({topics.length})
          </h3>
          <form onSubmit={handleAddTopic} className="space-y-2">
            <input
              type="text"
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder={selectedChapterId ? "Topic title (e.g. Rajasthan Budget)" : "Select a chapter first"}
              disabled={!selectedChapterId}
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] disabled:opacity-50"
              required
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={topicDesc}
                onChange={(e) => setTopicDesc(e.target.value)}
                placeholder="Topic note (optional)"
                disabled={!selectedChapterId}
                className="flex-1 px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!selectedChapterId}
                className="px-3.5 py-2 rounded-xl bg-[#7045D8] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </form>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {topics.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTopicId(t.id)}
                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs cursor-pointer ${
                  selectedTopicId === t.id
                    ? "bg-[#7045D8]/10 border-[#7045D8] font-bold"
                    : "border-slate-200 dark:border-[#31275E]"
                }`}
              >
                <span className="truncate">{t.title}</span>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await deleteCATopic(t.id);
                    const list = await fetchCATopics(selectedChapterId, true);
                    setTopics(list);
                    if (selectedTopicId === t.id) setSelectedTopicId(list[0]?.id || "");
                  }}
                  className="text-rose-500 p-1 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                  aria-label="Delete topic"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 2. Sub-Topics (+ Google Drive PDF) & MCQs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Sub-Topics */}
        <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <FileText size={14} /> 3. Sub-Topics &amp; Drive PDF ({subTopics.length})
          </h3>
          <form onSubmit={handleAddSubTopic} className="space-y-2">
            <input
              type="text"
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder={selectedTopicId ? "Sub-Topic title" : "Select a topic first"}
              disabled={!selectedTopicId}
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] disabled:opacity-50"
              required
            />
            <input
              type="text"
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              placeholder="Summary (optional)"
              disabled={!selectedTopicId}
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] disabled:opacity-50"
            />
            <div className="flex gap-2">
              <input
                type="url"
                value={subPdfUrl}
                onChange={(e) => setSubPdfUrl(e.target.value)}
                placeholder="Google Drive PDF share URL (https://drive.google.com/file/d/...)"
                disabled={!selectedTopicId}
                className="flex-1 px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!selectedTopicId}
                className="px-3.5 py-2 rounded-xl bg-[#7045D8] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </form>

          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {subTopics.map((s) => (
              <div
                key={s.id}
                onClick={() => setSelectedSubTopicId(s.id)}
                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs cursor-pointer gap-2 ${
                  selectedSubTopicId === s.id
                    ? "bg-[#7045D8]/10 border-[#7045D8] font-bold"
                    : "border-slate-200 dark:border-[#31275E]"
                }`}
              >
                <span className="truncate flex-1">{s.title}</span>
                {toGoogleDrivePreviewUrl(s.pdf_drive_url) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewPdf({ open: true, url: s.pdf_drive_url, title: s.pdf_title || s.title });
                    }}
                    className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye size={12} /> PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await deleteCASubTopic(s.id);
                    const list = await fetchCASubTopics(selectedTopicId, true);
                    setSubTopics(list);
                    if (selectedSubTopicId === s.id) setSelectedSubTopicId(list[0]?.id || "");
                  }}
                  className="text-rose-500 p-1 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                  aria-label="Delete sub-topic"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* MCQs inside Sub-Topic */}
        <section className="p-4 rounded-2xl bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 size={14} /> 4. Sub-Topic MCQs ({mcqs.length})
          </h3>
          <form onSubmit={handleAddMcq} className="space-y-2">
            <textarea
              value={mcqQuestion}
              onChange={(e) => setMcqQuestion(e.target.value)}
              placeholder={selectedSubTopicId ? "Question text..." : "Select a sub-topic first"}
              disabled={!selectedSubTopicId}
              rows={2}
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] disabled:opacity-50"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Option A" disabled={!selectedSubTopicId} required className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]" />
              <input type="text" value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Option B" disabled={!selectedSubTopicId} required className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]" />
              <input type="text" value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Option C" disabled={!selectedSubTopicId} className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]" />
              <input type="text" value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Option D" disabled={!selectedSubTopicId} className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]" />
            </div>
            <div className="flex gap-2 items-center">
              <select
                value={correctOpt}
                onChange={(e) => setCorrectOpt(e.target.value as any)}
                disabled={!selectedSubTopicId}
                className="px-2.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]"
              >
                <option value="A">Ans: A</option>
                <option value="B">Ans: B</option>
                <option value="C">Ans: C</option>
                <option value="D">Ans: D</option>
              </select>
              <input
                type="text"
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Explanation (optional)"
                disabled={!selectedSubTopicId}
                className="flex-1 px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26]"
              />
              <button
                type="submit"
                disabled={!selectedSubTopicId}
                className="px-3.5 py-2 rounded-xl bg-[#7045D8] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add MCQ
              </button>
            </div>
          </form>

          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {mcqs.map((m, idx) => (
              <div
                key={m.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs gap-2"
              >
                <span className="truncate">
                  {idx + 1}. {m.question} ({m.correct_option})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCAMcq(m.id);
                    setMcqs(await fetchCAMcqs(selectedSubTopicId));
                  }}
                  className="text-rose-500 p-1 hover:bg-rose-500/10 rounded-lg cursor-pointer shrink-0"
                  aria-label="Delete MCQ"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      <DrivePdfViewerModal
        isOpen={previewPdf.open}
        onClose={() => setPreviewPdf({ open: false, url: "", title: "" })}
        driveUrl={previewPdf.url}
        title={previewPdf.title}
      />
    </div>
  );
};
