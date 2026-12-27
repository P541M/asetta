import { describe, expect, it } from "vitest";
import { canDismissDayDialog, dayDialogHasUnsavedChanges } from "./dayDialog";

describe("dayDialogHasUnsavedChanges", () => {
  it("reports false when no form is active, even if a flag was left set", () => {
    expect(dayDialogHasUnsavedChanges(null, { add: true, edit: true })).toBe(false);
  });

  it("tracks only the currently active form's dirty state", () => {
    expect(dayDialogHasUnsavedChanges("add", { add: true, edit: false })).toBe(true);
    expect(dayDialogHasUnsavedChanges("add", { add: false, edit: true })).toBe(false);
    expect(dayDialogHasUnsavedChanges("edit", { add: false, edit: true })).toBe(true);
    expect(dayDialogHasUnsavedChanges("edit", { add: true, edit: false })).toBe(false);
  });
});

describe("canDismissDayDialog", () => {
  it("allows dismissal when no form is open or when the active form is clean", () => {
    expect(canDismissDayDialog(null, { add: false, edit: false })).toBe(true);
    expect(canDismissDayDialog("add", { add: false, edit: false })).toBe(true);
    expect(canDismissDayDialog("edit", { add: false, edit: false })).toBe(true);
  });

  it("blocks dismissal when the active add or edit form has unsaved changes", () => {
    expect(canDismissDayDialog("add", { add: true, edit: false })).toBe(false);
    expect(canDismissDayDialog("edit", { add: false, edit: true })).toBe(false);
  });

  it("blocks dismissal while a typed new assessment waits behind the edit form", () => {
    expect(canDismissDayDialog("edit", { add: true, edit: false })).toBe(false);
    expect(canDismissDayDialog("edit", { add: true, edit: true })).toBe(false);
  });

  it("allows dismissal again once dirty state is cleared or the form closes", () => {
    expect(canDismissDayDialog(null, { add: true, edit: true })).toBe(true);
    expect(canDismissDayDialog("add", { add: false, edit: false })).toBe(true);
    expect(canDismissDayDialog("edit", { add: false, edit: false })).toBe(true);
  });
});
