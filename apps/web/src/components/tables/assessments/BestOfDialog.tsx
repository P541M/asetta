import React, { useId, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { BestOfEdit } from "../../../hooks/useAssessmentWrites";
import { useDialogFocus } from "../../../hooks/useDialogFocus";
import { useScrollLock } from "../../../hooks/useScrollLock";
import type { Assessment } from "../../../types/assessment";
import { bestOfText, parseBestOfCount, sameSeries, sumOfLargest } from "../../../utils/bestOf";
import { formatDue, parseLocalDateTime } from "../../../utils/dateUtils";
import { formatPercent } from "../../../utils/gradeCalculations";
import { outlineDateText } from "../../../utils/urgency";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";

interface BestOfDialogProps {
  opened: Assessment;
  assessments: Assessment[];
  showWeight: boolean;
  now: Date;
  onSave: (edit: BestOfEdit) => Promise<void>;
  onClose: () => void;
}

/**
 * Dialog for creating, editing or removing a best-of group within one course.
 * Opened from a row's menu in the assessments list.
 */
const BestOfDialog = ({
  opened,
  assessments,
  showWeight,
  now,
  onSave,
  onClose,
}: BestOfDialogProps) => {
  useScrollLock(true);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  const titleId = useId();
  const countId = useId();
  const countErrorId = useId();

  const existingGroup = opened.bestOf?.group ?? null;

  const courseItems = useMemo(
    () =>
      assessments
        .filter(
          (assessment) =>
            assessment.id !== undefined &&
            assessment.courseName === opened.courseName &&
            !assessment.isBonus,
        )
        .sort(
          (a, b) =>
            parseLocalDateTime(a.dueDate, a.dueTime).getTime() -
            parseLocalDateTime(b.dueDate, b.dueTime).getTime(),
        ),
    [assessments, opened.courseName],
  );

  // Snapshot of the group's members at opening so `left` only removes members that were unticked
  const [initialMembers] = useState<string[]>(() =>
    existingGroup
      ? courseItems
          .filter((assessment) => assessment.bestOf?.group === existingGroup)
          .map((assessment) => assessment.id!)
      : sameSeries(assessments, opened),
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(initialMembers);
  const [countText, setCountText] = useState(() =>
    opened.bestOf ? String(opened.bestOf.count) : "",
  );
  const [countError, setCountError] = useState<string | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleMember = (id: string) => {
    setMembersError(null);
    setSaveError(null);
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const chosenItems = courseItems.filter((assessment) => selectedIds.includes(assessment.id!));
  const parsedCount = parseBestOfCount(countText);
  const summaryText = () => {
    if (parsedCount === null || chosenItems.length === 0) return null;
    if (chosenItems.length <= parsedCount) {
      return `All ${chosenItems.length} count until more are in the group.`;
    }
    const worth = sumOfLargest(
      chosenItems.map((assessment) => assessment.weight),
      parsedCount,
    );
    const label = `Best ${parsedCount} of ${chosenItems.length}`;
    return showWeight && worth > 0 ? `${label}, worth ${formatPercent(worth)} of the grade` : label;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = parseBestOfCount(countText);
    const liveIds = new Set(courseItems.map((assessment) => assessment.id!));
    const members = selectedIds.filter((id) => liveIds.has(id));

    const nextCountError = count === null ? "Enter a whole number from 1 to 100" : null;
    const nextMembersError = members.length < 2 ? "Choose at least 2 assessments" : null;
    setCountError(nextCountError);
    setMembersError(nextMembersError);
    setSaveError(null);
    if (nextCountError || nextMembersError || count === null) return;

    const left = existingGroup
      ? initialMembers.filter((id) => liveIds.has(id) && !members.includes(id))
      : [];

    setSaving(true);
    try {
      await onSave({ group: existingGroup, count, members, left });
      onClose();
    } catch (error) {
      console.error("Error saving best-of group:", error);
      setSaveError("The group wasn't saved. Try again.");
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!existingGroup) return;
    const liveIds = new Set(courseItems.map((assessment) => assessment.id!));
    const left = initialMembers.filter((id) => liveIds.has(id));
    if (left.length === 0) {
      onClose();
      return;
    }

    setSaveError(null);
    setSaving(true);
    try {
      await onSave({
        group: existingGroup,
        count: opened.bestOf?.count ?? 1,
        members: [],
        left,
      });
      onClose();
    } catch (error) {
      console.error("Error removing best-of group:", error);
      setSaveError("The group wasn't saved. Try again.");
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto surface-30 surface-inset-5 bg-card shadow-lg outline-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-1">
          <h3 id={titleId} className="text-heading text-foreground">
            Best-of group
          </h3>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            onClick={onClose}
            aria-label="Close"
          >
            <X aria-hidden />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-5 pb-5">
          <p className="text-body text-muted-foreground">
            Only the best marks in the group count toward your grade.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor={countId}>How many count</Label>
            <Input
              id={countId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={countText}
              onChange={(e) => {
                setCountText(e.target.value);
                setCountError(null);
                setSaveError(null);
              }}
              aria-invalid={Boolean(countError)}
              aria-describedby={countError ? countErrorId : undefined}
              className="w-28 tabular-nums"
            />
            {countError && (
              <p id={countErrorId} role="alert" className="text-meta text-destructive">
                {countError}
              </p>
            )}
          </div>

          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-body font-semibold text-foreground">
              Assessments in the group
            </legend>
            <div className="space-y-1.5">
              {courseItems.map((item) => {
                const id = item.id!;
                const checked = selectedIds.includes(id);
                const otherGroup =
                  item.bestOf && item.bestOf.group !== existingGroup
                    ? bestOfText(item.bestOf)
                    : null;
                return (
                  <label
                    key={id}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-card card-p-3 bg-secondary/50 transition-colors hover:bg-accent/50"
                  >
                    <Checkbox checked={checked} onCheckedChange={() => toggleMember(id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium text-foreground">
                        {item.assignmentName}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-1.5 text-meta text-muted-foreground">
                        <span className="min-w-0 break-words">
                          {item.needsReview
                            ? outlineDateText(item)
                            : formatDue(item.dueDate, null, now)}
                        </span>
                        {showWeight && item.weight > 0 && (
                          <span>· {formatPercent(item.weight)}</span>
                        )}
                        {otherGroup && <span>· {otherGroup}</span>}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {membersError && (
              <p role="alert" className="text-meta text-destructive">
                {membersError}
              </p>
            )}
          </fieldset>

          {/* Always mounted: a live region that arrives with its text isn't announced */}
          <p aria-live="polite" className="min-h-5 text-meta text-muted-foreground">
            {summaryText()}
          </p>

          {saveError && (
            <p role="alert" className="text-meta text-destructive">
              {saveError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {existingGroup && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-destructive hover:text-destructive"
                onClick={handleRemove}
                disabled={saving}
              >
                Remove group
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Save
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BestOfDialog;
