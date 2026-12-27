import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/router";
import { createPortal } from "react-dom";
import { Semester } from "@/types/semester";
import { getLastSemesterId } from "@/utils/lastSemester";
import { canOpenNewSemester, newSemesterPath } from "@/utils/semesterList";
import { semesterToOpen } from "@/utils/semesterOrder";
import {
  askToDelete,
  changeDelete,
  dismissTarget,
  endDelete,
  withoutQuestions,
  type SemesterDeletes,
} from "@/utils/semesterDelete";
import { useAuth } from "../../../contexts/AuthContext";
import type { TabType } from "../../../contexts/TabContext";
import {
  countAssessments,
  createSemester,
  deleteSemester,
  renameSemester,
  saveSemesterOrder,
} from "../../../hooks/semesterWrites";
import { useSaveState } from "../../../hooks/pendingWrites";
import ManageSemestersModal, { loadSortableSemesterList } from "./ManageSemestersModal";

interface SemestersDialogProps {
  semesters: Semester[];
  setSemesters: Dispatch<SetStateAction<Semester[]>>;
  activeSemester: Semester | null;
  /** The open tab, which decides where a new semester opens. */
  tab: TabType;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The one Semesters dialog for the whole signed-in layout. Held by DashboardLayout because
 * SemesterTabs mounts twice (sidebar and phone bar) and the Add tab opens the same dialog.
 */
const SemestersDialog = ({
  semesters,
  setSemesters,
  activeSemester,
  tab,
  isOpen,
  onClose,
}: SemestersDialogProps) => {
  const { user } = useAuth();
  const router = useRouter();
  const [newSemester, setNewSemester] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  // The state only arrives on the next render, so a second Enter in the same stretch would get past it
  const addingRef = useRef(false);
  const latestReorder = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [deletes, setDeletes] = useState<SemesterDeletes>({});
  // The state only arrives on the next render, so a second press in the same stretch would get past it
  const deletingIds = useRef(new Set<string>());
  // A semester added without the server stays in the dialog, which then says it isn't saved
  const [keptOnDevice, setKeptOnDevice] = useState(false);
  const { isWaiting } = useSaveState(user?.uid ?? null);

  // Fetched while there may still be a connection: the Add tab opens the dialog without the semester
  // menu, and a semester added offline needs the list to show in
  useEffect(() => {
    if (isOpen) loadSortableSemesterList().catch(() => {});
  }, [isOpen]);

  const close = () => {
    onClose();
    setNewSemester("");
    setError(null);
    setKeptOnDevice(false);
    setDeletes(withoutQuestions);
  };

  const dismiss = () => {
    const target = dismissTarget(semesters, deletes);
    if (target === "question") setDeletes(withoutQuestions);
    if (target === "dialog") close();
  };

  const handleAddSemester = async () => {
    if (addingRef.current || isAdding) return;
    const semesterName = newSemester.trim();
    if (semesterName === "" || !user) return;

    addingRef.current = true;
    setError(null);
    setIsAdding(true);
    try {
      let isUnsent = false;
      const id = await createSemester(user.uid, semesterName, () => {
        isUnsent = true;
      });
      if (id === null) {
        setError(`Semester "${semesterName}" already exists. Choose another name.`);
        return;
      }

      if (canOpenNewSemester({ isWaiting: isUnsent, isOnline: navigator.onLine })) {
        router.push(newSemesterPath(id, tab));
        close();
      } else {
        setNewSemester("");
        setKeptOnDevice(isUnsent);
      }
    } catch (err) {
      console.error("Error adding semester:", err);
      setError("The semester wasn't added. Try again.");
    } finally {
      addingRef.current = false;
      setIsAdding(false);
    }
  };

  const handleAskDelete = (id: string) => {
    if (!user) return;
    setError(null);
    setDeletes((all) => askToDelete(all, id));
    countAssessments(user.uid, id).then(
      (count) => setDeletes((all) => changeDelete(all, id, { count })),
      (err) => console.error("Error counting assessments:", err),
    );
  };

  const handleConfirmDelete = async (id: string) => {
    if (!user || deletingIds.current.has(id)) return;
    deletingIds.current.add(id);
    setError(null);
    setDeletes((all) => changeDelete(all, id, { step: "deleting" }));
    try {
      await deleteSemester(user.uid, id, async () => {
        // Leave the semester before it goes: the list drops it as the write starts, and its page
        // would turn into the empty one behind the dialog
        if (id === activeSemester?.id) {
          const next = semesterToOpen(
            semesters.filter((sem) => sem.id !== id),
            getLastSemesterId(user.uid),
          );
          await router.push(next ? `/dashboard/${next.id}/${tab}` : "/dashboard/assessments");
        }
      });
      setDeletes((all) => endDelete(all, id));
    } catch (err) {
      console.error("Error deleting semester:", err);
      setDeletes((all) => changeDelete(all, id, { step: "failed" }));
    } finally {
      deletingIds.current.delete(id);
    }
  };

  /** True when the new name was saved, so the row knows to close its editor. */
  const handleEditSave = async (id: string, newName: string): Promise<boolean> => {
    if (!user) return false;

    setError(null);
    try {
      const updatedName = newName.trim();
      const renamed = await renameSemester(user.uid, id, updatedName);
      if (!renamed) {
        setError(`Semester "${updatedName}" already exists. Choose another name.`);
        return false;
      }
      return true;
    } catch (err) {
      console.error("Error updating semester:", err);
      setError("The semester wasn't renamed. Try again.");
      return false;
    }
  };

  // Optimistic reorder: without the local set, rows snap back until the batch commits
  const handleReorder = async (newSemesters: Semester[]) => {
    const reorder = ++latestReorder.current;
    const previousSemesters = semesters;
    setSemesters(newSemesters);
    setError(null);

    if (!user) return;
    try {
      await saveSemesterOrder(
        user.uid,
        newSemesters.map((sem) => sem.id),
      );
    } catch (err) {
      console.error("Error updating semester order:", err);
      // A newer drag has replaced this order, and its own save decides what shows
      if (reorder !== latestReorder.current) return;
      setSemesters(previousSemesters);
      setError("The new order wasn't saved. Try again.");
    }
  };

  if (!isOpen) {
    return null;
  }

  /* One surface owns all semester management: add, reorder, rename, delete. Out of the sidebar,
     whose stacking context and tint the dialog would take on. */
  return createPortal(
    <ManageSemestersModal
      semesters={semesters}
      selectedSemester={activeSemester?.name ?? ""}
      onClose={close}
      onDismiss={dismiss}
      onReorder={handleReorder}
      onEdit={handleEditSave}
      deletes={deletes}
      onAskDelete={handleAskDelete}
      onConfirmDelete={handleConfirmDelete}
      onCancelDelete={() => setDeletes(withoutQuestions)}
      addValue={newSemester}
      onAddValueChange={(value) => {
        setNewSemester(value);
        if (error) setError(null);
      }}
      onAdd={handleAddSemester}
      isAdding={isAdding}
      error={error}
      isUnsaved={keptOnDevice && isWaiting}
    />,
    document.body,
  );
};

export default SemestersDialog;
