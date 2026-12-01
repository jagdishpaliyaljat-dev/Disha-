// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  CURRENT_AFFAIRS_SUBJECT,
  getCombinedSubjects,
  getCombinedChapters,
  addChapter,
  addTopic,
  loadUserQuestionsStore,
  UserQuestionsStore,
} from "../src/utils/questionsStorage";

describe("Current Affairs as a Standard Subject", () => {
  let emptyStore: UserQuestionsStore;

  beforeEach(() => {
    localStorage.clear();
    emptyStore = {
      ...loadUserQuestionsStore(),
      customSubjects: [],
      customChapters: [],
      customTopics: [],
      customQuestions: [],
      deletedSubjectIds: [],
    };
  });

  it("includes Current Affairs automatically in getCombinedSubjects", () => {
    const subjects = getCombinedSubjects(emptyStore);
    const ca = subjects.find((s) => s.id === CURRENT_AFFAIRS_SUBJECT.id);
    expect(ca).toBeDefined();
    expect(ca?.name).toBe("Current Affairs");
    expect(ca?.hindiName).toBe("करेंट अफेयर्स");
  });

  it("does not duplicate Current Affairs if already created in customSubjects", () => {
    const storeWithCustomCA: UserQuestionsStore = {
      ...emptyStore,
      customSubjects: [
        {
          id: "sub_ca_cloud",
          name: "Current Affairs",
          hindiName: "करेंट अफेयर्स",
          order: 5,
        },
      ],
    };
    const subjects = getCombinedSubjects(storeWithCustomCA);
    const caMatches = subjects.filter(
      (s) => s.name.toLowerCase() === "current affairs"
    );
    expect(caMatches).toHaveLength(1);
    expect(caMatches[0].id).toBe("sub_ca_cloud");
  });

  it("supports standard chapters and topics under sub_current_affairs identically to other subjects", () => {
    let store = addChapter(emptyStore, {
      id: "chap_ca_nov",
      subjectId: CURRENT_AFFAIRS_SUBJECT.id,
      title: "November 2026 Current Affairs",
      hindiTitle: "नवंबर 2026 करेंट अफेयर्स",
      number: 1,
      topics: [],
    });

    store = addTopic(store, {
      id: "top_ca_rpsc",
      chapterId: "chap_ca_nov",
      subjectId: CURRENT_AFFAIRS_SUBJECT.id,
      title: "Rajasthan Schemes",
      hindiTitle: "राजस्थान प्रमुख योजनाएँ",
      number: 1,
      questions: [],
    });

    const chapters = getCombinedChapters(store).filter(
      (c) => c.subjectId === CURRENT_AFFAIRS_SUBJECT.id
    );
    expect(chapters).toHaveLength(1);
    expect(chapters[0].topics?.some((t) => t.id === "top_ca_rpsc")).toBe(true);
  });
});
