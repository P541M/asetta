import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Semester } from "@/types/semester";
import type { SemesterDeletes } from "@/utils/semesterDelete";
import SortableSemester from "./SortableSemester";

interface SortableSemesterListProps {
  semesters: Semester[];
  selectedSemester: string;
  /** The semesters in their new order, after a drag that moved one. */
  onReorder: (reordered: Semester[]) => void;
  onEdit: (id: string, name: string) => Promise<boolean>;
  deletes: SemesterDeletes;
  onAskDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
}

/**
 * The drag-to-reorder list in Manage semesters. Its own chunk (dnd-kit), loaded with the modal
 * rather than with every dashboard page.
 */
const SortableSemesterList = ({
  semesters,
  selectedSemester,
  onReorder,
  onEdit,
  deletes,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
}: SortableSemesterListProps) => {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const oldIndex = semesters.findIndex((s) => s.id === active.id);
    const newIndex = semesters.findIndex((s) => s.id === over.id);
    onReorder(arrayMove(semesters, oldIndex, newIndex));
  };

  return (
    <>
      <p className="mb-2 text-meta text-muted-foreground">Drag to reorder.</p>
      <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={semesters.map((s) => s.id)}
            strategy={verticalListSortingStrategy}
          >
            {semesters.map((semester) => (
              <SortableSemester
                key={semester.id}
                semester={semester}
                isSelected={selectedSemester === semester.name}
                onEdit={onEdit}
                deletion={deletes[semester.id]}
                onAskDelete={onAskDelete}
                onConfirmDelete={onConfirmDelete}
                onCancelDelete={onCancelDelete}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </>
  );
};

export default SortableSemesterList;
