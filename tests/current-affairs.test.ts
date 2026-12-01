import { describe, it, expect } from "vitest";
import {
  toGoogleDrivePreviewUrl,
  mapCAMcqsToSessionQuestions,
} from "../src/services/currentAffairsService";

describe("Current Affairs Service", () => {
  it("converts Google Drive share/open/id links into in-app /preview URLs", () => {
    expect(
      toGoogleDrivePreviewUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing")
    ).toBe("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/preview");

    expect(
      toGoogleDrivePreviewUrl("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz")
    ).toBe("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/preview");

    expect(toGoogleDrivePreviewUrl("1AbCdEfGhIjKlMnOpQrStUvWxYz")).toBe(
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/preview"
    );

    expect(toGoogleDrivePreviewUrl("https://example.com/file.pdf")).toBeNull();
    expect(toGoogleDrivePreviewUrl("")).toBeNull();
  });

  it("maps sub-topic MCQs into MCQSession Question objects", () => {
    const mapped = mapCAMcqsToSessionQuestions(
      [
        {
          id: "q1",
          subtopic_id: "sub1",
          question: "Who won the award?",
          option_a: "Option A",
          option_b: "Option B",
          option_c: "Option C",
          option_d: "Option D",
          correct_option: "B",
          explanation: "Verified explanation",
          exam_tag: "RAS Current Affairs",
          display_order: 0,
        },
      ],
      "Awards 2026"
    );

    expect(mapped).toHaveLength(1);
    expect(mapped[0].id).toBe("ca_q1");
    expect(mapped[0].correctAnswer).toBe("B");
    expect(mapped[0].options).toHaveLength(4);
    expect(mapped[0].examSource).toBe("RAS Current Affairs");
  });
});
