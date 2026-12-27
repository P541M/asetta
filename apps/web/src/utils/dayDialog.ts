export type DayDialogForm = "add" | "edit" | null;

export interface DayDialogDirtyState {
  add: boolean;
  edit: boolean;
}

/** Whether the form currently shown in DayDialog holds unsaved input. */
export function dayDialogHasUnsavedChanges(
  activeForm: DayDialogForm,
  dirty: DayDialogDirtyState,
): boolean {
  if (activeForm === "edit") return dirty.edit;
  if (activeForm === "add") return dirty.add;
  return false;
}

/**
 * Backdrop clicks and dialog-level Escape only dismiss when nothing typed would be lost: in the
 * form shown, or in the add form kept hidden behind the edit form.
 */
export function canDismissDayDialog(
  activeForm: DayDialogForm,
  dirty: DayDialogDirtyState,
): boolean {
  if (activeForm === "edit" && dirty.add) return false;
  return !dayDialogHasUnsavedChanges(activeForm, dirty);
}
