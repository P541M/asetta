import React, { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { CircleAlert } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useAssessmentWrites } from "../../hooks/useAssessmentWrites";
import { useNow } from "../../hooks/useNow";
import { useUnsavedNotes } from "../../hooks/useNoteSave";
import { useUndoableDelete } from "../../hooks/useUndoableDelete";
import { calendarDaysUntil } from "../../utils/dateUtils";
import { dueMoment } from "../../utils/dueMoment";
import { Assessment, AssessmentStatus, AssessmentsTableProps } from "../../types/assessment";
import { arrangeRows, withLocalChanges, type ClosedNote } from "../../utils/assessmentRows";
import { coursesForEdit } from "../../utils/courseSuggestions";
import { resolveCourseColor } from "../../constants/courseColors";
import { isCompletedStatus } from "../../constants/assessment";
import { Alert, AlertDescription } from "../ui/alert";
import PanelHeader from "../ui/PanelHeader";
import SearchField from "../ui/SearchField";
import UndoNotice from "../ui/UndoNotice";
import AssessmentEditForm from "./assessments/AssessmentEditForm";
import AssessmentRow from "./assessments/AssessmentRow";
import BestOfDialog from "./assessments/BestOfDialog";
import BulkActionsBar from "./assessments/BulkActionsBar";
import EarlierToggle from "./assessments/EarlierToggle";
import GroupHeader from "./assessments/GroupHeader";
import NoRows from "./assessments/NoRows";
import { useRowSelection } from "./assessments/useRowSelection";
import ViewMenu from "./assessments/ViewMenu";

const AssessmentsTable: React.FC<AssessmentsTableProps> = ({
  assessments,
  semesterId,
  courses,
  summary,
  courseColors,
  settings,
}) => {
  const { displayPreferences } = useAuth();
  const { saveEdit, saveStatus, saveStatuses, saveBestOf } = useAssessmentWrites(semesterId);
  const { notice, deletingIds, remove, undo, dismiss } = useUndoableDelete(semesterId);
  const { filter, setFilter, sort, setSort, search, setSearch } = settings;
  const { showDaysTillDue, showWeight, showNotes } = displayPreferences;
  const now = useNow();
  const [showEarlier, setShowEarlier] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bestOfId, setBestOfId] = useState<string | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [closedNote, setClosedNote] = useState<ClosedNote | null>(null);
  const [bulkStatus, setBulkStatus] = useState<AssessmentStatus | null>(null);
  // How many statuses the last refused save held; 0 when it went through
  const [unsavedCount, setUnsavedCount] = useState(0);

  // No sort by what the rows don't show
  const hiddenSorts = showWeight ? [] : ["weight"];
  const activeSort = hiddenSorts.includes(sort) ? "due" : sort;

  // Under a heading that names the course, or in one course's view, the rows don't repeat it
  const columns = { showCourse: activeSort !== "course", showWeight };
  const colorOf = (courseName: string) => resolveCourseColor(courseColors[courseName], courseName);

  const unsavedNotes = useUnsavedNotes(semesterId, assessments);
  const current = useMemo(
    () => withLocalChanges(assessments, deletingIds, closedNote, unsavedNotes),
    [assessments, deletingIds, closedNote, unsavedNotes],
  );
  const { groups, earlierCount, visibleIds } = useMemo(
    () => arrangeRows(current, { filter, search, sort: activeSort, editingId, showEarlier, now }),
    [current, filter, search, activeSort, editingId, showEarlier, now],
  );
  const bestOfOpened = bestOfId ? current.find(({ id }) => id === bestOfId) : undefined;
  const selection = useRowSelection(visibleIds);
  const { selected } = selection;

  const handleStatusChange = async (assessmentId: string, status: AssessmentStatus) => {
    setUnsavedCount(0);
    try {
      await saveStatus(assessmentId, status);
    } catch (error) {
      console.error("Error updating assessment status:", error);
      setUnsavedCount(1);
    }
  };

  // A refused batch changes nothing, so the rows stay selected and Confirm tries again
  const handleBulkStatusUpdate = async () => {
    if (!bulkStatus || selected.length === 0) return;
    setUnsavedCount(0);
    try {
      await saveStatuses(selected, bulkStatus);
      selection.clear();
      setBulkStatus(null);
    } catch (error) {
      console.error("Error performing bulk status update:", error);
      setUnsavedCount(selected.length);
    }
  };

  // Gone at once, with an undo in place of "Are you sure"
  const handleDelete = (toDelete: Assessment[]) => {
    selection.drop(toDelete.map((assessment) => assessment.id ?? ""));
    void remove(toDelete);
  };

  const handleEditClick = (assessment: Assessment) => {
    if (!assessment.id) return;
    setEditingId(assessment.id);
    setOpenNoteId(null);
  };

  // Back to the row's menu, where the edit began. A new date can move the row, so focus also
  // brings it into the window; if the row left the filtered list, focus the first visible menu.
  const handleEditClose = () => {
    const closedId = editingId;
    flushSync(() => setEditingId(null));
    const menus = document.querySelectorAll<HTMLElement>(`[data-row-menu="${closedId}"]`);
    const target =
      Array.from(menus).find((menu) => menu.offsetParent !== null) ??
      Array.from(document.querySelectorAll<HTMLElement>("[data-row-menu]")).find(
        (menu) => menu.offsetParent !== null,
      );
    target?.focus();
  };

  // A semester with nothing in it has nothing to search or filter, and its empty state leads to
  // the Add tab
  const isEmpty = current.length === 0;

  return (
    <div className="panel-body">
      <PanelHeader
        title="Assessments"
        summary={summary}
        withAdd={!isEmpty}
        actions={
          !isEmpty && (
            <>
              <SearchField
                value={search}
                onValueChange={setSearch}
                label="Search assessments"
                className="w-full sm:w-56"
              />
              <ViewMenu
                filter={filter}
                onFilterChange={setFilter}
                hasDatesToCheck={current.some((a) => a.needsReview)}
                sorting={{ sort, onSortChange: setSort, hidden: hiddenSorts }}
              />
            </>
          )
        }
      />

      {/* Its own width, not the window's, decides between cards and columns (globals.css). The
          dialogs stay outside: a container would trap them. */}
      <div className="@container/list">
        {unsavedCount > 0 && (
          <Alert variant="destructive" className="mb-4">
            <CircleAlert aria-hidden />
            <AlertDescription>
              {unsavedCount === 1
                ? "The status wasn't saved. Try again."
                : "The statuses weren't saved. Try again."}
            </AlertDescription>
          </Alert>
        )}
        {selected.length > 0 && (
          <BulkActionsBar
            selectedCount={selected.length}
            newStatus={bulkStatus}
            onStatusSelect={setBulkStatus}
            onConfirmStatusUpdate={handleBulkStatusUpdate}
            onCancelStatusUpdate={() => {
              setBulkStatus(null);
              setUnsavedCount(0);
            }}
            onDeleteSelected={() =>
              handleDelete(current.filter((a) => selected.includes(a.id ?? "")))
            }
            onClearSelection={() => {
              selection.clear();
              selection.setIsSelecting(false);
              setBulkStatus(null);
              setUnsavedCount(0);
            }}
          />
        )}

        {groups.length === 0 ? (
          <NoRows
            isEmpty={isEmpty}
            search={search}
            onShowAll={() => {
              setSearch("");
              setFilter("all");
            }}
          />
        ) : (
          <div className="space-y-8">
            {groups.map(({ title, assessments: rows }, groupIndex) => (
              <section key={title ?? "all"} className="space-y-2">
                <GroupHeader
                  title={title}
                  courseColor={activeSort === "course" && title ? colorOf(title) : null}
                  count={rows.length}
                  columns={columns}
                  selectAll={
                    groupIndex === 0
                      ? {
                          checked: selection.allSelected,
                          onToggle: selection.toggleAll,
                          isSelecting: selection.showCheckboxes,
                          onSelecting: selection.setIsSelecting,
                          onClear: selection.clear,
                        }
                      : undefined
                  }
                />
                {groupIndex === 0 && earlierCount > 0 && (
                  <EarlierToggle
                    count={earlierCount}
                    isOpen={showEarlier}
                    onToggle={() => setShowEarlier(!showEarlier)}
                  />
                )}
                {rows.map((assessment) =>
                  editingId === assessment.id ? (
                    <AssessmentEditForm
                      key={`editing-${assessment.id}`}
                      assessment={assessment}
                      courses={coursesForEdit(courses, assessments, assessment)}
                      courseColors={courseColors}
                      showWeight={showWeight}
                      onSave={(changes) => saveEdit(assessment.id ?? "", changes)}
                      onClose={handleEditClose}
                    />
                  ) : (
                    <AssessmentRow
                      key={assessment.id}
                      assessment={assessment}
                      semesterId={semesterId}
                      courseColor={columns.showCourse ? colorOf(assessment.courseName) : null}
                      now={now}
                      daysTillDue={
                        isCompletedStatus(assessment.status)
                          ? null
                          : calendarDaysUntil(dueMoment(assessment), now)
                      }
                      isSelected={selected.includes(assessment.id || "")}
                      onToggleSelect={() => selection.toggle(assessment.id || "")}
                      showPhoneCheckbox={selection.showCheckboxes}
                      columns={columns}
                      showDaysTillDue={showDaysTillDue}
                      showNotes={showNotes}
                      onStatusChange={(value) =>
                        assessment.id && handleStatusChange(assessment.id, value)
                      }
                      isNoteOpen={openNoteId === assessment.id}
                      onNoteOpen={() => setOpenNoteId(assessment.id ?? null)}
                      onNoteClose={(notes) => {
                        if (assessment.id) {
                          setClosedNote({ id: assessment.id, notes, over: assessments });
                        }
                        setOpenNoteId(null);
                      }}
                      onEditClick={() => handleEditClick(assessment)}
                      onBestOfClick={() => assessment.id && setBestOfId(assessment.id)}
                      onDeleteClick={() => handleDelete([assessment])}
                    />
                  ),
                )}
              </section>
            ))}
          </div>
        )}
      </div>
      {bestOfOpened && (
        <BestOfDialog
          key={bestOfOpened.id}
          opened={bestOfOpened}
          assessments={current}
          showWeight={showWeight}
          now={now}
          onSave={saveBestOf}
          onClose={() => setBestOfId(null)}
        />
      )}
      <UndoNotice notice={notice} onUndo={undo} onDismiss={dismiss} />
    </div>
  );
};

export default AssessmentsTable;
