import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/router";
import { createPortal } from "react-dom";
import { Semester } from "@/types/semester";
import { getLastSemesterId } from "@/utils/lastSemester";
import { newSemesterPath } from "@/utils/semesterList";
import { semesterToOpen } from "@/utils/semesterOrder";
import { useAuth } from "../../../contexts/AuthContext";
import type { TabType } from "../../../contexts/TabContext";
import {
  createSemester,
  deleteSemester,
  renameSemester,
  saveSemesterOrder,
} from "../../../hooks/semesterWrites";
import ConfirmationModal from "../../common/ConfirmationModal";
import ManageSemestersModal from "./ManageSemestersModal";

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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [semesterToDelete, setSemesterToDelete] = useState<Semester | null>(null);

  const handleAddSemester = async () => {
    if (addingRef.current || isAdding) return;
    const semesterName = newSemester.trim();
    if (semesterName === "" || !user) return;

    addingRef.current = true;
    setError(null);
    setIsAdding(true);
    try {
      const id = await createSemester(user.uid, semesterName);
      if (id === null) {
        setError(`Semester "${semesterName}" already exists. Choose another name.`);
        return;
      }

      router.push(newSemesterPath(id, tab));
      setNewSemester("");
      setError(null);
      onClose();
    } catch (err) {
      console.error("Error adding semester:", err);
      setError("The semester wasn't added. Try again.");
    } finally {
      addingRef.current = false;
      setIsAdding(false);
    }
  };

  const handleDeleteSemester = (id: string) => {
    const semToDelete = semesters.find((sem) => sem.id === id);
    if (!semToDelete) return;

    setError(null);
    setSemesterToDelete(semToDelete);
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!user || !semesterToDelete) return;

    setError(null);
    try {
      await deleteSemester(user.uid, semesterToDelete.id, async () => {
        // Leave the semester before it goes: the list drops it as the write starts, and its page
        // would turn into the empty one behind the dialog
        if (semesterToDelete.id === activeSemester?.id) {
          const next = semesterToOpen(
            semesters.filter((sem) => sem.id !== semesterToDelete.id),
            getLastSemesterId(user.uid),
          );
          await router.push(next ? `/dashboard/${next.id}/${tab}` : "/dashboard/assessments");
        }
      });
    } catch (err) {
      console.error("Error deleting semester:", err);
      setError("The semester wasn't deleted. Try again.");
    } finally {
      setShowDeleteModal(false);
      setSemesterToDelete(null);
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

  if (!isOpen && !showDeleteModal) {
    return null;
  }

  /* One surface owns all semester management: add, reorder, rename, delete. Out of the sidebar,
     whose stacking context and tint the dialogs would take on. */
  return createPortal(
    <>
      {isOpen && (
        <ManageSemestersModal
          semesters={semesters}
          selectedSemester={activeSemester?.name ?? ""}
          onClose={() => {
            onClose();
            setNewSemester("");
            setError(null);
          }}
          onReorder={handleReorder}
          onEdit={handleEditSave}
          onDelete={handleDeleteSemester}
          addValue={newSemester}
          onAddValueChange={(value) => {
            setNewSemester(value);
            if (error) setError(null);
          }}
          onAdd={handleAddSemester}
          isAdding={isAdding}
          error={error}
        />
      )}

      <ConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setSemesterToDelete(null);
        }}
        onConfirm={handleConfirmDelete}
        title="Delete semester"
        message={`Are you sure you want to delete the semester "${semesterToDelete?.name}" and all its assessments? This action cannot be undone.`}
        confirmText="Delete"
        variant="danger"
      />
    </>,
    document.body,
  );
};

export default SemestersDialog;
