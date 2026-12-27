import { describe, expect, it } from "vitest";
import type { Assessment } from "@/types/assessment";
import { inSchoolZone } from "./dueMoment";
import { makeAssessment } from "@/test/assessments";
import {
  assessmentDetails,
  MAX_NOTES_LENGTH,
  notesText,
  notesToRetry,
  notesToSave,
  unsavedNotesText,
} from "./notes";

describe("notesText", () => {
  it("puts each paragraph, heading and line break on its own line", () => {
    expect(notesText("<h2>Plan</h2><p>Read chapter 4</p><p>Skip 6.3<br>Ask about 7</p>")).toBe(
      "Plan\nRead chapter 4\nSkip 6.3\nAsk about 7",
    );
  });

  it("marks list items, nested ones too", () => {
    expect(
      notesText(
        "<ul><li><p>Bring ID</p></li><li><p>Pens</p><ol><li><p>Blue</p></li></ol></li></ul>",
      ),
    ).toBe("• Bring ID\n• Pens\n• Blue");
  });

  it("keeps the words of formatted text and links, without the markup", () => {
    expect(
      notesText('<p>See <a href="https://example.com">the <strong>practice</strong> exam</a></p>'),
    ).toBe("See the practice exam");
  });

  it("reads escaped characters as the student typed them", () => {
    expect(notesText("<p>a &lt; b &amp;&amp; c&nbsp;&gt; d</p>")).toBe("a < b && c > d");
    expect(notesText("<p>&amp;lt;</p>")).toBe("&lt;");
  });

  it("drops empty lines and empty list items", () => {
    expect(notesText("<p></p><p>One</p><p> </p><ul><li><p></p></li></ul><p>Two</p>")).toBe(
      "One\nTwo",
    );
  });

  it("returns an empty string for no notes", () => {
    expect(notesText("")).toBe("");
    expect(notesText("<p></p>")).toBe("");
  });
});

describe("notesToSave", () => {
  it("keeps the editor's HTML as it is", () => {
    expect(notesToSave("<p>Bring a <strong>calculator</strong></p>")).toBe(
      "<p>Bring a <strong>calculator</strong></p>",
    );
  });

  it("saves nothing for a note with no text, so the row goes back to having none", () => {
    expect(notesToSave("")).toBeNull();
    expect(notesToSave("<p></p>")).toBeNull();
    expect(notesToSave("<p>&nbsp; </p><ul><li><p></p></li></ul>")).toBeNull();
  });
});

describe("MAX_NOTES_LENGTH", () => {
  it("is the cap in firestore.rules", () => {
    expect(MAX_NOTES_LENGTH).toBe(100_000);
  });
});

describe("assessmentDetails", () => {
  it("lists the assessment's fields, then the note as plain text", () => {
    const text = assessmentDetails(
      makeAssessment({ assignmentName: "Midterm", notes: "<p>Open book</p>", weight: 25 }),
    );
    expect(text).toContain("Midterm");
    expect(text).toContain("CIS 3760");
    expect(text).toContain("25%");
    expect(text).toContain("Not started");
    expect(text).toMatch(/Open book$/);
    expect(text).not.toContain("<p>");
  });

  it("leaves out an empty note and an unset weight", () => {
    const text = assessmentDetails(makeAssessment({ notes: "", weight: 0 }));
    expect(text).not.toMatch(/notes/i);
    expect(text).not.toContain("0%");
  });

  it("marks bonus work on the weight line", () => {
    expect(assessmentDetails(makeAssessment({ weight: 5, isBonus: true }))).toContain(
      "Weight: 5% (bonus)",
    );
    expect(assessmentDetails(makeAssessment({ weight: 0, isBonus: true }))).toContain(
      "Weight: 0% (bonus)",
    );
  });

  it("marks best-of groups on the weight line", () => {
    expect(
      assessmentDetails(makeAssessment({ weight: 2.5, bestOf: { group: "q", count: 8, of: 10 } })),
    ).toContain("Weight: 2.5% (best 8 of 10)");
  });
});

describe("assessmentDetails with a school zone", () => {
  const assessment = makeAssessment({ dueDate: "2026-10-15", dueTime: "23:59" });
  const dueLine = (value: Assessment) =>
    assessmentDetails(value)
      .split("\n")
      .find((line) => line.startsWith("Due:"));

  it("names the zone only when the time here isn't the stored one", () => {
    const read = inSchoolZone(assessment, "America/Toronto");
    if (process.env.TZ === "America/Toronto") {
      expect(dueLine(read)).toBe(dueLine(assessment));
    } else {
      expect(dueLine(read)).toContain("GMT+5:30");
      expect(dueLine(read)).toContain("16");
    }
    expect(dueLine(assessment)).not.toContain("GMT");
  });
});

describe("notesToRetry", () => {
  const editedAt = new Date(2026, 9, 15, 12, 0);
  const before = new Date(2026, 9, 15, 11, 0);
  const after = new Date(2026, 9, 15, 13, 0);
  const unsaved = { notes: "<p>Mine</p>", editedAt, savedNotes: "<p>Start</p>" };

  it("saves the student's text when the note is unchanged since", () => {
    expect(notesToRetry(unsaved, { notes: "<p>Start</p>", updatedAt: before })).toBe("<p>Mine</p>");
  });

  it("saves the student's text when only the time is newer", () => {
    expect(notesToRetry(unsaved, { notes: "<p>Start</p>", updatedAt: after })).toBe("<p>Mine</p>");
  });

  it("keeps a newer note ahead of the student's", () => {
    expect(notesToRetry(unsaved, { notes: "<p>Theirs</p>", updatedAt: after })).toBe(
      "<p>Theirs</p><p>Mine</p>",
    );
  });

  it("replaces a different note that is older", () => {
    expect(notesToRetry(unsaved, { notes: "<p>Theirs</p>", updatedAt: before })).toBe(
      "<p>Mine</p>",
    );
  });

  it("adds nothing to a note that already ends with the student's", () => {
    const saved = { notes: "<p>Theirs</p><p>Mine</p>", updatedAt: after };
    expect(notesToRetry(unsaved, saved)).toBe("<p>Theirs</p><p>Mine</p>");
  });

  it("keeps a newer note over an emptied one", () => {
    const emptied = { ...unsaved, notes: null };
    expect(notesToRetry(emptied, { notes: "<p>Theirs</p>", updatedAt: after })).toBe(
      "<p>Theirs</p>",
    );
  });

  it("saves the student's text when the note was removed", () => {
    expect(notesToRetry(unsaved, { notes: null, updatedAt: after })).toBe("<p>Mine</p>");
  });

  it("reads a Firestore timestamp, and takes a missing time as not newer", () => {
    const timestamp = { toMillis: () => after.getTime() };
    expect(notesToRetry(unsaved, { notes: "<p>Theirs</p>", updatedAt: timestamp })).toBe(
      "<p>Theirs</p><p>Mine</p>",
    );
    expect(notesToRetry(unsaved, { notes: "<p>Theirs</p>" })).toBe("<p>Mine</p>");
  });
});

describe("unsavedNotesText", () => {
  const lab = { name: "Lab 1", courseName: "CIS 3760" };
  const quiz = { name: "Quiz 1", courseName: "MATH 1200" };

  it("says nothing when every note is saved", () => {
    expect(unsavedNotesText([])).toBeNull();
  });

  it("names one or two notes with their courses", () => {
    expect(unsavedNotesText([lab])).toContain("Lab 1 (CIS 3760)");
    const two = unsavedNotesText([lab, quiz]);
    expect(two).toContain("Lab 1 (CIS 3760)");
    expect(two).toContain("Quiz 1 (MATH 1200)");
  });

  it("names the first of three and counts the rest", () => {
    const text = unsavedNotesText([lab, quiz, quiz]);
    expect(text).toContain("Lab 1 (CIS 3760)");
    expect(text).toContain("2 others");
  });
});
