import { useEffect, useRef, type ReactNode } from "react";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import type { CourseUpdate } from "../../hooks/useCourseUpdate";
import type { Assessment } from "../../types/assessment";
import type { CourseUpdateAnswer } from "../../types/courseUpdate";
import {
  NEW,
  tickKey,
  type ChangedLine,
  type FoundLine,
  type GoneLine,
  type UpdateLines,
} from "../../utils/courseUpdate";
import {
  addText,
  leftOutText,
  MAY_MISS_SOME,
  MESSAGE_ONLY_NAMED,
  otherCourseText,
} from "../../utils/courseUpdateText";
import { dueText, inSchoolZone } from "../../utils/dueMoment";
import { formatPercent } from "../../utils/gradeCalculations";
import { countOf } from "../../utils/text";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import SameAsMenu from "./SameAsMenu";
import UpdateCard, { type Change } from "./UpdateCard";

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2">
    <h4 className="text-item text-foreground">{title}</h4>
    {children}
  </section>
);

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-body text-muted-foreground wrap-anywhere">{children}</p>
);

interface UpdateReviewProps {
  update: CourseUpdate;
  courseName: string;
  answer: CourseUpdateAnswer;
  /** The course's assessments as they were when the answer arrived. */
  saved: Assessment[];
  lines: UpdateLines;
  ticks: ReadonlySet<string>;
  isApplying: boolean;
  failure: string | null;
  now: Date;
}

/** What differs, one card for each assessment, and the button that makes the ticked changes. */
const UpdateReview = ({
  update,
  courseName,
  answer,
  saved,
  lines,
  ticks,
  isApplying,
  failure,
  now,
}: UpdateReviewProps) => {
  const { schoolTimeZone } = useAuth();
  const { links } = update;
  const source = answer.source;
  const leftOut = leftOutText(answer.leftOut, courseName);

  // Picking in a card's menu can move the card to another group, and its button with it
  const picked = useRef<string | null>(null);
  const pick = (foundId: string, value: string) => {
    picked.current = foundId;
    update.link(foundId, value);
  };
  useEffect(() => {
    const foundId = picked.current;
    if (!foundId) return;
    picked.current = null;
    document.querySelector<HTMLElement>(`[data-same-as="${CSS.escape(foundId)}"]`)?.focus();
  }, [links]);

  const says = (words: string) =>
    words ? (
      <p>
        The {source} says: &quot;{words}&quot;
      </p>
    ) : (
      <p>We couldn&apos;t find the exact words, so check the {source}.</p>
    );

  const change = (key: string, label: ReactNode, detail?: ReactNode): Change => ({
    key,
    isTicked: ticks.has(key),
    label,
    detail,
  });

  const dateText = (dueDate: string, dueTime: string) =>
    dueText(inSchoolZone({ dueDate, dueTime }, schoolTimeZone), true, now);
  const due = (dueDate: string | null, dueTime: string) =>
    dueDate === null ? "No due date yet" : `From ${dateText(dueDate, dueTime)}`;

  const menu = (foundId: string, foundName: string, value: string, options: Assessment[]) => (
    <SameAsMenu
      foundId={foundId}
      foundName={foundName}
      value={value}
      options={options}
      disabled={isApplying}
      now={now}
      onPick={pick}
    />
  );

  const changedCard = (line: ChangedLine) => {
    const { id, foundId, foundName, date, weight, unclearDate } = line;
    const changes: Change[] = [];
    if (date) {
      changes.push(
        change(
          tickKey(id, "date"),
          <>
            <span className="block">{due(date.from.dueDate, date.from.dueTime)}</span>
            <span className="block font-medium">
              To {dateText(date.to.dueDate, date.to.dueTime)}
            </span>
          </>,
          <>
            {date.isCounted && <p>Counted from the date you have now.</p>}
            {says(date.words)}
          </>,
        ),
      );
    }
    if (weight) {
      changes.push(
        change(
          tickKey(id, "weight"),
          <>
            <span className="block">Weight from {formatPercent(weight.from)}</span>
            <span className="block font-medium">To {formatPercent(weight.to)}</span>
          </>,
          says(weight.words),
        ),
      );
    }
    const options = [...saved.filter((one) => one.id === id), ...lines.unmatched];

    return (
      <UpdateCard
        key={foundId}
        name={line.assignmentName}
        changes={changes}
        disabled={isApplying}
        onTick={update.tick}
      >
        {unclearDate && (
          <Note>
            The {source} says &quot;{unclearDate}&quot;, which isn&apos;t one clear day. Set the
            date in your assessments.
          </Note>
        )}
        {!date && !weight && !unclearDate && (
          <Note>Its date and weight are the same as yours, so nothing changes.</Note>
        )}
        {foundName && (
          <Note>
            The {source} calls it {foundName}.
          </Note>
        )}
        {(foundName || links[foundId]) &&
          menu(foundId, foundName ?? line.assignmentName, id, options)}
      </UpdateCard>
    );
  };

  const foundCard = ({ found, kind }: FoundLine) => {
    const isNew = kind === "new";
    const words = [...new Set([found.words.date, found.words.weight].filter(Boolean))];
    const quoted =
      words.length > 0 ? words.map((one) => <div key={one}>{says(one)}</div>) : says("");
    const changes = isNew
      ? [
          change(
            tickKey(found.id, "add"),
            addText(
              {
                dueDate: found.dueDate ?? "",
                dueTime: found.dueTime ?? "23:59",
                weight: found.weight ?? 0,
                needsReview: found.dueDate ? undefined : true,
              },
              now,
              schoolTimeZone,
            ),
            quoted,
          ),
        ]
      : [];
    return (
      <UpdateCard
        key={found.id}
        name={found.assignmentName}
        changes={changes}
        disabled={isApplying}
        onTick={update.tick}
      >
        {!isNew && (
          <>
            <Note>Choose which of your assessments this is.</Note>
            <div className="text-meta text-muted-foreground wrap-anywhere">{quoted}</div>
          </>
        )}
        {isNew && lines.unmatched.length > 0 && (
          <Note>Is this one you already have under another name?</Note>
        )}
        {(!isNew || lines.unmatched.length > 0) &&
          menu(found.id, found.assignmentName, isNew ? NEW : "", lines.unmatched)}
      </UpdateCard>
    );
  };

  const goneCard = ({ id, assignmentName, hasMark, hasNotes }: GoneLine) => {
    const loses =
      hasMark && hasNotes
        ? "Its mark and notes go too."
        : hasMark
          ? "Its mark goes too."
          : hasNotes
            ? "Its notes go too."
            : null;
    return (
      <UpdateCard
        key={id}
        name={assignmentName}
        changes={[
          change(
            tickKey(id, "remove"),
            "Delete it",
            loses && <p className="text-destructive">{loses}</p>,
          ),
        ]}
        disabled={isApplying}
        onTick={update.tick}
      />
    );
  };

  const fresh = lines.found.filter(({ kind }) => kind === "new");
  const unplaced = lines.found.filter(({ kind }) => kind === "unplaced");

  return (
    <>
      <p className="text-body text-muted-foreground">
        Tick what&apos;s right. Marks, notes and statuses stay as they are.
      </p>
      {answer.otherCourse && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden />
          <AlertDescription className="wrap-anywhere">
            {otherCourseText(answer.otherCourse, courseName)}
          </AlertDescription>
        </Alert>
      )}
      {leftOut && <Note>{leftOut}</Note>}
      {source === "message" && <Note>{MESSAGE_ONLY_NAMED}</Note>}
      {lines.mayMissSome && <Note>{MAY_MISS_SOME}</Note>}

      {lines.changed.length > 0 && <Group title="Changed">{lines.changed.map(changedCard)}</Group>}
      {fresh.length > 0 && <Group title="New">{fresh.map(foundCard)}</Group>}
      {unplaced.length > 0 && <Group title="Which one is it?">{unplaced.map(foundCard)}</Group>}
      {lines.gone.length > 0 && (
        <Group title="No longer in the outline">
          <Note>
            Tick one only if the work was dropped. Work you added yourself can be listed here too.
          </Note>
          {lines.gone.map(goneCard)}
        </Group>
      )}

      {failure && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={update.close} disabled={isApplying}>
          Cancel
        </Button>
        <Button type="button" onClick={update.apply} disabled={isApplying || ticks.size === 0}>
          {isApplying
            ? "Updating..."
            : ticks.size === 0
              ? "Make changes"
              : `Make ${countOf(ticks.size, "change")}`}
        </Button>
      </div>
    </>
  );
};

export default UpdateReview;
