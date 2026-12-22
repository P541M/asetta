import { useCallback, useEffect, useMemo, useState } from "react";
import { getFromLocalStorage, setToLocalStorage } from "../../../utils/localStorage";
import { NEEDS_REVIEW_FILTER } from "../../../utils/semesterAssessments";

/**
 * The assessments table's filter, sort and search. Filter and sort are kept in localStorage, except
 * the transient dates-to-check filter, which ends when the last placeholder date is fixed.
 */
export function useTableSettings(datesToCheck: number) {
  const [keptFilter, setKeptFilter] = useState<string>(() =>
    getFromLocalStorage<string>("assessmentFilter", "all"),
  );
  const [isChecking, setIsChecking] = useState(false);
  const [sort, setSort] = useState<string>(() =>
    getFromLocalStorage<string>("assessmentSort", "due"),
  );
  const [search, setSearch] = useState("");

  // Fixing the last date ends the filter; an effect would paint an empty list first.
  if (isChecking && datesToCheck === 0) {
    setIsChecking(false);
  }

  const filter = isChecking ? NEEDS_REVIEW_FILTER : keptFilter;

  const setFilter = useCallback((next: string) => {
    if (next === NEEDS_REVIEW_FILTER) {
      setIsChecking(true);
    } else {
      setIsChecking(false);
      setKeptFilter(next);
    }
  }, []);

  const showDatesToCheck = useCallback(() => {
    setIsChecking(true);
    setSearch("");
  }, []);

  useEffect(() => {
    setToLocalStorage("assessmentFilter", keptFilter);
  }, [keptFilter]);

  useEffect(() => {
    setToLocalStorage("assessmentSort", sort);
  }, [sort]);

  return useMemo(
    () => ({ filter, setFilter, sort, setSort, search, setSearch, showDatesToCheck }),
    [filter, setFilter, sort, search, showDatesToCheck],
  );
}

export type TableSettings = ReturnType<typeof useTableSettings>;
