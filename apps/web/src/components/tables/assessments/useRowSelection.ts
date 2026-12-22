import { useState } from "react";

/** Only what is on screen: a row a search or filter hides must not be changed or deleted along. */
export function visibleSelection(
  selectedIds: readonly string[],
  visibleIds: readonly string[],
): string[] {
  return selectedIds.filter((id) => visibleIds.includes(id));
}

export function isAllSelected(selectedCount: number, visibleCount: number): boolean {
  return visibleCount > 0 && selectedCount === visibleCount;
}

export function toggleRowId(selectedIds: readonly string[], id: string): string[] {
  return selectedIds.includes(id)
    ? selectedIds.filter((rowId) => rowId !== id)
    : [...selectedIds, id];
}

/** Replaces the whole selection, hidden rows included, matching the Select all checkbox. */
export function toggleAllRows(allSelected: boolean, visibleIds: readonly string[]): string[] {
  return allSelected ? [] : [...visibleIds];
}

export function dropRowIds(selectedIds: readonly string[], ids: readonly string[]): string[] {
  return selectedIds.filter((id) => !ids.includes(id));
}

/** Row selection state for the assessments table, scoped to what is currently visible. */
export function useRowSelection(visibleIds: readonly string[]) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // Phones show a checkbox on each card only once the student asks to select
  const [isSelecting, setIsSelecting] = useState(false);

  const selected = visibleSelection(selectedIds, visibleIds);
  const allSelected = isAllSelected(selected.length, visibleIds.length);
  const showCheckboxes = isSelecting || selected.length > 0;

  return {
    selected,
    allSelected,
    showCheckboxes,
    setIsSelecting,
    toggle: (id: string) => setSelectedIds((prev) => toggleRowId(prev, id)),
    toggleAll: () => setSelectedIds(toggleAllRows(allSelected, visibleIds)),
    clear: () => setSelectedIds([]),
    drop: (ids: readonly string[]) => setSelectedIds((prev) => dropRowIds(prev, ids)),
  };
}
