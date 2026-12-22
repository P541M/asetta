import { useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/router";
import { createPortal } from "react-dom";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { Semester } from "@/types/semester";
import { newSemesterPath } from "@/utils/semesterList";
import { useAuth } from "../../../contexts/AuthContext";
import type { TabType } from "../../../contexts/TabContext";
import { db } from "../../../lib/firestore";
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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [semesterToDelete, setSemesterToDelete] = useState<Semester | null>(null);

  const handleAddSemester = async () => {
    if (newSemester.trim() === "" || !user) return;

    try {
      setIsAdding(true);
      const semesterName = newSemester.trim();
      const semColRef = collection(db, "users", user.uid, "semesters");

      const exists = semesters.some((sem) => sem.name.toLowerCase() === semesterName.toLowerCase());
      if (exists) {
        alert(`Semester "${semesterName}" already exists.`);
        setIsAdding(false);
        return;
      }

      const orderQuery = query(semColRef, orderBy("order", "desc"), limit(1));
      const orderSnapshot = await getDocs(orderQuery);
      const currentHighestOrder = orderSnapshot.docs[0]?.data()?.order ?? -1;

      const docRef = await addDoc(semColRef, {
        name: semesterName,
        createdAt: new Date(),
        order: currentHighestOrder + 1,
      });

      router.push(newSemesterPath(docRef.id, tab));
      setNewSemester("");
      onClose();
    } catch (error) {
      console.error("Error adding semester:", error);
      alert("Failed to add semester. Please try again.");
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteSemester = (id: string) => {
    const semToDelete = semesters.find((sem) => sem.id === id);
    if (!semToDelete) return;

    setSemesterToDelete(semToDelete);
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!user || !semesterToDelete) return;

    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, "users", user.uid, "semesters", semesterToDelete.id));

      const assessmentsRef = collection(
        db,
        "users",
        user.uid,
        "semesters",
        semesterToDelete.id,
        "assessments",
      );
      const assessmentSnapshot = await getDocs(assessmentsRef);
      assessmentSnapshot.docs.forEach((assessmentDoc) => batch.delete(assessmentDoc.ref));

      // Leave the semester before it goes: the list drops it as the write starts, and its page
      // would turn into the empty one behind the dialog
      if (semesterToDelete.id === activeSemester?.id) {
        const next = semesters.find((sem) => sem.id !== semesterToDelete.id);
        await router.push(next ? `/dashboard/${next.id}/${tab}` : "/dashboard/assessments");
      }

      await batch.commit();

      setShowDeleteModal(false);
      setSemesterToDelete(null);
    } catch (error) {
      console.error("Error deleting semester:", error);
      alert("Failed to delete semester. Please try again.");
    }
  };

  const handleEditSave = async (id: string, newName: string) => {
    if (!user) return;

    try {
      const updatedName = newName.trim();
      const existingWithSameName = semesters.some(
        (sem) => sem.id !== id && sem.name.toLowerCase() === updatedName.toLowerCase(),
      );
      if (existingWithSameName) {
        alert(`Semester "${updatedName}" already exists.`);
        return;
      }

      await updateDoc(doc(db, "users", user.uid, "semesters", id), {
        name: updatedName,
        updatedAt: new Date(),
      });
    } catch (error) {
      console.error("Error updating semester:", error);
      alert("Failed to update semester name. Please try again.");
    }
  };

  // Optimistic reorder: without the local set, rows snap back until the batch commits
  const handleReorder = async (newSemesters: Semester[]) => {
    setSemesters(newSemesters);

    if (user) {
      try {
        const batch = writeBatch(db);
        newSemesters.forEach((sem, index) => {
          batch.update(doc(db, "users", user.uid, "semesters", sem.id), { order: index });
        });
        await batch.commit();
      } catch (error) {
        console.error("Error updating semester order:", error);
      }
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
          }}
          onReorder={handleReorder}
          onEdit={handleEditSave}
          onDelete={handleDeleteSemester}
          addValue={newSemester}
          onAddValueChange={setNewSemester}
          onAdd={handleAddSemester}
          isAdding={isAdding}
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
