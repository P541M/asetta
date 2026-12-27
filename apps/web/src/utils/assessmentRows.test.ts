import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import { arrangeRows, withLocalChanges } from "./assessmentRows";

const now = new Date(2026, 9, 15, 12, 0);

const finished = (id: string, dueDate = "2026-10-10") =>
  makeAssessment({ id, dueDate, status: "Submitted" });

const open = (id: string, dueDate = "2026-10-20") =>
  makeAssessment({ id, dueDate, status: "Not started" });

describe("arrangeRows", () => {
  const defaults = {
    filter: "all",
    search: "",
    sort: "due",
    editingId: null,
    showEarlier: false,
    now,
  };

  it("does not fold fewer than 3 finished-earlier assessments", () => {
    const items = [finished("f1"), finished("f2"), open("o1")];
    const result = arrangeRows(items, defaults);
    expect(result.earlierCount).toBe(0);
    expect(result.visibleIds).toEqual(["f1", "f2", "o1"]);
  });

  it("folds 3 or more finished-earlier assessments in date order with no filter or search", () => {
    const items = [finished("f1"), finished("f2"), finished("f3"), open("o1")];
    const folded = arrangeRows(items, defaults);
    expect(folded.earlierCount).toBe(3);
    expect(folded.visibleIds).toEqual(["o1"]);
    expect(folded.groups).toHaveLength(1);
    expect(folded.groups[0].assessments.map((a) => a.id)).toEqual(["o1"]);

    const unfolded = arrangeRows(items, { ...defaults, showEarlier: true });
    expect(unfolded.earlierCount).toBe(3);
    expect(unfolded.visibleIds).toEqual(["f1", "f2", "f3", "o1"]);
  });

  it("keeps the group when every assessment is folded so the toggle stays visible", () => {
    const items = [finished("f1"), finished("f2"), finished("f3")];
    const result = arrangeRows(items, defaults);
    expect(result.earlierCount).toBe(3);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].assessments).toEqual([]);
    expect(result.visibleIds).toEqual([]);
  });

  it.each([
    ["another sort", { sort: "course" }],
    ["a filter", { filter: "submitted" }],
    ["a search", { search: "CIS" }],
  ])("does not fold under %s", (_, override) => {
    const items = [finished("f1"), finished("f2"), finished("f3")];
    const result = arrangeRows(items, { ...defaults, ...override });
    expect(result.earlierCount).toBe(0);
    expect(result.visibleIds).toEqual(["f1", "f2", "f3"]);
  });

  it("keeps the row being edited even when the filter no longer matches it", () => {
    const items = [
      makeAssessment({ id: "edited", status: "Submitted", needsReview: false }),
      open("o1"),
    ];
    const result = arrangeRows(items, {
      ...defaults,
      filter: "not_submitted",
      editingId: "edited",
    });
    expect(result.visibleIds).toEqual(["edited", "o1"]);
  });
});

describe("withLocalChanges", () => {
  it("returns the same array when nothing is pending", () => {
    const items = [open("a1"), open("a2")];
    expect(withLocalChanges(items, [], null)).toBe(items);
  });

  it("leaves out assessments that are being deleted", () => {
    const items = [open("a1"), open("a2"), open("a3")];
    const result = withLocalChanges(items, ["a2"], null);
    expect(result.map((a) => a.id)).toEqual(["a1", "a3"]);
  });

  it("lays a closed note over its row only until a new snapshot arrives", () => {
    const firstSnapshot = [open("a1"), open("a2")];
    const closedNote = { id: "a1", notes: "<p>Bring a calculator</p>", over: firstSnapshot };

    const overlaid = withLocalChanges(firstSnapshot, [], closedNote);
    expect(overlaid[0].notes).toBe("<p>Bring a calculator</p>");
    expect(firstSnapshot[0].notes).toBeUndefined();

    const nextSnapshot = [...firstSnapshot];
    expect(withLocalChanges(nextSnapshot, [], closedNote)).toBe(nextSnapshot);
  });

  it("lays an unsaved note over its row, over a closed note and newer snapshots too", () => {
    const firstSnapshot = [open("a1"), open("a2")];
    const closedNote = { id: "a1", notes: "<p>Closed</p>", over: firstSnapshot };
    const unsaved = new Map([
      ["a1", { notes: "<p>Unsaved</p>", editedAt: new Date(2026, 9, 15, 11, 0), savedNotes: null }],
    ]);

    expect(withLocalChanges(firstSnapshot, [], closedNote, unsaved)[0].notes).toBe(
      "<p>Unsaved</p>",
    );
    expect(withLocalChanges([...firstSnapshot], [], closedNote, unsaved)[0].notes).toBe(
      "<p>Unsaved</p>",
    );
    expect(withLocalChanges(firstSnapshot, [], null, new Map())).toBe(firstSnapshot);
  });
});
