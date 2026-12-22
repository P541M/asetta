import { describe, expect, it } from "vitest";
import {
  dropRowIds,
  isAllSelected,
  toggleAllRows,
  toggleRowId,
  visibleSelection,
} from "./useRowSelection";

describe("useRowSelection logic", () => {
  it("hides non-visible rows from the selection and restores them when they show again", () => {
    const selectedIds = ["a1", "a2", "a3"];
    expect(visibleSelection(selectedIds, ["a1", "a3"])).toEqual(["a1", "a3"]);
    expect(visibleSelection(selectedIds, ["a1", "a2", "a3"])).toEqual(["a1", "a2", "a3"]);
  });

  it("reports allSelected as false for an empty list", () => {
    expect(isAllSelected(0, 0)).toBe(false);
    expect(isAllSelected(1, 2)).toBe(false);
    expect(isAllSelected(2, 2)).toBe(true);
  });

  it("toggles a single row id on and off", () => {
    expect(toggleRowId(["a1"], "a2")).toEqual(["a1", "a2"]);
    expect(toggleRowId(["a1", "a2"], "a1")).toEqual(["a2"]);
  });

  it("replaces the whole selection on select all, hidden rows included", () => {
    expect(toggleAllRows(false, ["a1", "a2"])).toEqual(["a1", "a2"]);
    expect(toggleAllRows(true, ["a1", "a2"])).toEqual([]);
  });

  it("drops only the given ids", () => {
    expect(dropRowIds(["a1", "a2", "a3"], ["a2"])).toEqual(["a1", "a3"]);
    expect(dropRowIds(["a1", "a2", "a3"], ["a1", "a3"])).toEqual(["a2"]);
  });
});
