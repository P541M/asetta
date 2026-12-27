import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DocumentData } from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import {
  COURSE_GONE,
  NOT_SENT,
  outlineSelection,
  requestCourseUpdate,
} from "../lib/courseUpdateClient";
import { messageProblem } from "../lib/upload/constants";
import { failedUpload, type UploadStop } from "../lib/uploadClient";
import type { Assessment } from "../types/assessment";
import type { CourseUpdateAnswer, UpdateSource } from "../types/courseUpdate";
import {
  addsStillNew,
  currentTicks,
  updateLines,
  updatePlan,
  type Links,
} from "../utils/courseUpdate";
import type { UpdateUndo } from "../utils/courseUpdateSteps";
import { changesMade, madeText, undoneExceptText } from "../utils/courseUpdateText";
import { getTodayDateString } from "../utils/dateUtils";
import { applyCourseUpdate, undoCourseUpdate } from "./courseUpdates";
import { isOnlyWayBack, type DeleteNotice } from "./deleteUndo";

export type Stage =
  | { name: "form"; stop: UploadStop | null }
  | { name: "reading" }
  | {
      name: "review";
      answer: CourseUpdateAnswer;
      /** The course's assessments as they were when the answer arrived. */
      saved: Assessment[];
      isApplying: boolean;
      failure: string | null;
    }
  | { name: "left"; names: string[] };

interface Notice {
  courseName: string;
  semesterId: string;
  notice: DeleteNotice;
  undo: UpdateUndo | null;
}

const EMPTY_FORM: Stage = { name: "form", stop: null };

/**
 * The update of one course from a new outline or a message: the dialog's state, and the notice
 * with Undo that outlives it. `place` is the course whose page the address names.
 */
export function useCourseUpdate(
  semesterId: string,
  assessments: Assessment[],
  place: string | null,
) {
  const { user } = useAuth();
  const [courseName, setCourseName] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>(EMPTY_FORM);
  const [kind, setKindState] = useState<UpdateSource>("outline");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [links, setLinks] = useState<Links>({});
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const [held, setHeld] = useState<Notice | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);

  const live = useRef(assessments);
  useEffect(() => {
    live.current = assessments;
  }, [assessments]);
  /** The read and review on screen; a late answer for another one is ignored. */
  const run = useRef<object | null>(null);
  const reading = useRef<AbortController | null>(null);
  const before = useRef(new Map<string, DocumentData>());
  const undoing = useRef(false);

  const stopReading = useCallback(() => {
    run.current = null;
    reading.current?.abort();
  }, []);
  useEffect(() => stopReading, [stopReading]);

  if (
    held?.notice.stays &&
    !isUndoing &&
    !isOnlyWayBack(held.notice) &&
    place !== held.courseName
  ) {
    setHeld(null);
  }

  const open = (course: string) => {
    stopReading();
    setCourseName(course);
    setStage(EMPTY_FORM);
    setKindState("outline");
    setFile(null);
    setText("");
    setAgreed(false);
  };

  const close = () => {
    stopReading();
    setCourseName(null);
  };

  const clearStop = () => setStage((now) => (now.name === "form" ? EMPTY_FORM : now));

  const setKind = (next: UpdateSource) => {
    setKindState(next);
    clearStop();
  };

  const chooseFiles = (picked: File[]) => {
    const selection = outlineSelection(picked);
    if (!selection) return;
    if ("error" in selection) {
      setFile(null);
      setStage({ name: "form", stop: failedUpload(selection.error) });
      return;
    }
    setFile(selection.file);
    clearStop();
  };

  const read = async () => {
    const source = kind === "outline" ? file : text;
    if (!user || courseName === null || !source || !agreed) return;
    const problem = typeof source === "string" ? messageProblem(source) : null;
    if (problem) {
      setStage({ name: "form", stop: failedUpload(problem) });
      return;
    }
    const mine = {};
    run.current = mine;
    const controller = new AbortController();
    reading.current = controller;
    setStage({ name: "reading" });
    const outcome = await requestCourseUpdate(
      user,
      { semesterId, courseName, source },
      controller.signal,
    );
    if (run.current !== mine) return;
    if (outcome.status !== "success") {
      setStage({ name: "form", stop: outcome });
      return;
    }
    before.current = new Map();
    setLinks({});
    setChoices({});
    setStage({
      name: "review",
      answer: outcome.answer,
      saved: live.current.filter((assessment) => assessment.courseName === courseName),
      isApplying: false,
      failure: null,
    });
  };

  const review = useMemo(() => {
    if (stage.name !== "review") return null;
    const lines = updateLines(stage.saved, stage.answer, links);
    return { lines, ticks: currentTicks(lines, stage.answer, choices) };
  }, [stage, links, choices]);

  const apply = async () => {
    if (!user || courseName === null || stage.name !== "review" || !review || stage.isApplying) {
      return;
    }
    const mine = run.current;
    const isShown = () => mine !== null && run.current === mine;
    const inCourse = live.current.filter((assessment) => assessment.courseName === courseName);
    // New ones would go under a name the course no longer has
    if (inCourse.length === 0) {
      setStage({ ...stage, failure: COURSE_GONE });
      return;
    }
    const plan = updatePlan(review.lines, review.ticks, {
      courseName,
      today: getTodayDateString(),
      saved: stage.saved,
    });
    const { adds, left: alreadyAdded } = addsStillNew(plan.adds, inCourse, stage.saved);
    setStage({ ...stage, isApplying: true, failure: null });
    try {
      const result = await applyCourseUpdate(user, semesterId, { ...plan, adds }, before.current);
      const count = changesMade(result.undo);
      if (count > 0) {
        setHeld({
          courseName,
          semesterId,
          notice: {
            message: madeText(count, courseName),
            isError: false,
            action: "Undo",
            stays: true,
          },
          undo: result.undo,
        });
      }
      if (!isShown()) return;
      const names = [...alreadyAdded, ...result.left];
      if (names.length > 0) setStage({ name: "left", names });
      else close();
    } catch (error) {
      console.error("Error updating the course:", error);
      if (isShown()) {
        setStage({ ...stage, isApplying: false, failure: NOT_SENT });
        return;
      }
      setHeld({
        courseName,
        semesterId,
        notice: { message: `${courseName} wasn't updated`, isError: true, action: null },
        undo: null,
      });
    }
  };

  const undo = async () => {
    if (!user || !held?.undo || undoing.current) return;
    const { undo: taken } = held;
    // Unless another update's notice, or a dismissal, took this one's place meanwhile
    const replace = (next: Notice | null) => setHeld((now) => (now?.undo === taken ? next : now));
    undoing.current = true;
    setIsUndoing(true);
    replace({ ...held, notice: { ...held.notice, message: "Undoing the update", isError: false } });
    try {
      const { left } = await undoCourseUpdate(user, held.semesterId, taken);
      replace(
        left.length === 0
          ? null
          : {
              ...held,
              notice: { message: undoneExceptText(left), isError: true, action: null },
              undo: taken,
            },
      );
    } catch (error) {
      console.error("Error undoing the update:", error);
      replace({
        ...held,
        notice: { message: "Couldn't undo the update", isError: true, action: "Try again" },
      });
    } finally {
      undoing.current = false;
      setIsUndoing(false);
    }
  };

  const dismiss = useCallback(() => setHeld(null), []);

  return {
    courseName,
    stage,
    review,
    kind,
    file,
    text,
    agreed,
    links,
    open,
    close,
    setKind,
    chooseFiles,
    setText: (next: string) => {
      setText(next);
      // A busy answer's notice sends again by itself, so it stays while the message is edited
      setStage((now) => (now.name === "form" && now.stop?.status === "error" ? EMPTY_FORM : now));
    },
    setAgreed,
    read,
    apply,
    link: (foundId: string, to: string) => setLinks((now) => ({ ...now, [foundId]: to })),
    tick: (key: string, ticked: boolean) => setChoices((now) => ({ ...now, [key]: ticked })),
    notice: held?.notice ?? null,
    undo,
    dismiss,
  };
}

export type CourseUpdate = ReturnType<typeof useCourseUpdate>;
