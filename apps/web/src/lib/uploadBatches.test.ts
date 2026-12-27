import { describe, expect, it, vi } from "vitest";
import type { ExtractionResult } from "../types/upload";
import { newAssessments } from "./upload/alreadyThere";
import { MAX_TOTAL_UPLOAD_BYTES } from "./upload/constants";
import {
  answeredResult,
  moveCheckData,
  movedAssessments,
  type SavedOutline,
  type SemesterAssessment,
} from "./upload/moved";
import { normalizeExtractedAssessment, type ExtractedAssessment } from "./upload/normalize";
import { addAnswer, progressText, sendFiles, uploadBatches } from "./uploadBatches";
import type { UploadAnswer, UploadOutcome } from "./uploadClient";

const MB = 1024 * 1024;
const file = (name: string, size: number) => ({ name, size });
const sizes = (batches: unknown[][]) => batches.map((batch) => batch.length);

const found = (assignmentName: string, dueDate?: string): ExtractedAssessment =>
  normalizeExtractedAssessment(
    { courseName: "CIS 3760", assignmentName, dueDate, dueTime: "23:59", weight: 10 },
    { fallbackCourseName: "", fallbackAssignmentName: "", localDate: "2026-10-15" },
  );

const savedDoc = (id: string, assignmentName: string, dueDate: string): SemesterAssessment => ({
  id,
  courseName: "CIS 3760",
  assignmentName,
  dueDate,
  dueTime: "23:59",
});

/** Saves one outline into `semester` as the route does, so the next one reads what it added. */
const save = (
  semester: SemesterAssessment[],
  assessments: ExtractedAssessment[],
  idPrefix: string,
): SavedOutline => {
  const before = [...semester];
  const added = newAssessments(assessments, before).map((assessment, index) => ({
    id: `${idPrefix}-${index + 1}`,
    assessment,
  }));
  semester.push(...added.map(({ id, assessment }) => ({ ...assessment, id })));
  return { semester: before, found: assessments, added };
};

const result = (extra: Partial<ExtractionResult> = {}): ExtractionResult => ({
  processedFiles: 1,
  totalAssessments: 0,
  ...extra,
});

/** A request's answer as the browser reads it, after the trip over the network. */
const answerOf = (outline: SavedOutline, extra: Partial<ExtractionResult> = {}): UploadAnswer => ({
  status: "success",
  result: result({
    totalAssessments: outline.added.length,
    alreadyThere: outline.found.length - outline.added.length,
    moves: movedAssessments([outline]),
    ...extra,
  }),
  outlines: [JSON.parse(JSON.stringify(moveCheckData(outline))) as SavedOutline],
});

/** One answer per outline, each saved after the ones before it, then added up. */
const upload = (saved: SemesterAssessment[], ...uploads: ExtractedAssessment[][]) => {
  const semester = [...saved];
  const answers = uploads.map((items, index) => answerOf(save(semester, items, `r${index}`)));
  const added = answers.slice(1).reduce(addAnswer, addAnswer(null, answers[0]));
  return { answers, added };
};

describe("uploadBatches", () => {
  it("starts a new request when the next file won't fit", () => {
    const files = Array.from({ length: 5 }, (_, i) => file(`${i}.pdf`, MB));
    expect(sizes(uploadBatches(files))).toEqual([4, 1]);
    expect(uploadBatches(files).flat()).toEqual(files);
  });

  it("fills a request exactly to the limit and not a byte over", () => {
    const half = MAX_TOTAL_UPLOAD_BYTES / 2;
    expect(sizes(uploadBatches([file("a", half), file("b", half)]))).toEqual([2]);
    expect(sizes(uploadBatches([file("a", half), file("b", half + 1)]))).toEqual([1, 1]);
  });

  it("keeps the order of the pick around a large file", () => {
    const [a, big, b, c] = [file("a", 10), file("big", 4 * MB), file("b", 10), file("c", 10)];
    const batches = uploadBatches([a, big, b, c]);
    expect(batches).toEqual([[a], [big], [b, c]]);
    expect(batches.flat()).toEqual([a, big, b, c]);
  });

  it("keeps two files of the same name and size", () => {
    expect(uploadBatches([file("a", 10), file("a", 10)])).toEqual([[file("a", 10), file("a", 10)]]);
    expect(uploadBatches([])).toEqual([]);
  });

  it("stays under the platform's limit with the longest names", async () => {
    const form = new FormData();
    form.append("semesterId", "a".repeat(20));
    form.append("localDate", "2026-10-15");
    form.append("filesLeft", "10");
    const size = Math.floor(MAX_TOTAL_UPLOAD_BYTES / 10);
    for (let i = 0; i < 10; i++) {
      const name = `${"語".repeat(250)}${i}.pdf`;
      form.append("files", new File([new Uint8Array(size)], name, { type: "application/pdf" }));
    }
    expect((await new Response(form).arrayBuffer()).byteLength).toBeLessThan(4_500_000);
  });
});

describe("progressText", () => {
  it("counts the files only when the upload takes several requests", () => {
    expect(progressText({ from: 1, to: 3, total: 3 })).toBe("Processing your files...");
    expect(progressText({ from: 5, to: 8, total: 9 })).toBe("Reading files 5 to 8 of 9...");
    expect(progressText({ from: 5, to: 5, total: 5 })).toBe("Reading file 5 of 5...");
  });
});

describe("addAnswer", () => {
  it("returns the first answer's result as it is", () => {
    const { answers, added } = upload([], [found("Midterm", "2026-11-02")]);
    expect(added.result).toBe(answers[0].result);
  });

  it("adds the counts up and joins courses by name", () => {
    const first: UploadAnswer = {
      status: "success",
      result: {
        processedFiles: 2,
        totalAssessments: 3,
        alreadyThere: 1,
        courseBreakdown: [
          { courseName: "CIS 3760", assessmentCount: 2 },
          { courseName: "CIS 2750", assessmentCount: 1 },
        ],
      },
      unreadFiles: [{ name: "a.pdf", reason: "no_text" }],
    };
    const second: UploadAnswer = {
      status: "success",
      result: {
        processedFiles: 1,
        totalAssessments: 4,
        datesToCheck: 2,
        processingTime: 5,
        courseBreakdown: [
          { courseName: "MATH 1200", assessmentCount: 1 },
          { courseName: "CIS 3760", assessmentCount: 3 },
        ],
      },
      unreadFiles: [{ name: "b.pdf", reason: "damaged" }],
    };
    const added = addAnswer(addAnswer(null, first), second);
    expect(added.result).toEqual({
      processedFiles: 3,
      totalAssessments: 7,
      alreadyThere: 1,
      datesToCheck: 2,
      processingTime: 5,
      courseBreakdown: [
        { courseName: "CIS 3760", assessmentCount: 5 },
        { courseName: "CIS 2750", assessmentCount: 1 },
        { courseName: "MATH 1200", assessmentCount: 1 },
      ],
      moves: [],
    });
    expect(added.unreadFiles.map(({ name }) => name)).toEqual(["a.pdf", "b.pdf"]);
  });

  it("asks once about the same outline in two requests", () => {
    const outline = [found("Midterm", "2026-11-09")];
    const { added } = upload([savedDoc("m1", "Midterm", "2026-11-02")], outline, outline);
    expect(added.result.moves).toHaveLength(1);
    expect(added.result.alreadyThere).toBe(1);
    expect(added.result.totalAssessments).toBe(1);
  });

  it.each([
    ["dated", "2026-11-02"],
    ["undated", undefined],
  ])("doesn't ask about one an earlier request added, %s", (_, firstDate) => {
    const { answers, added } = upload(
      [],
      [found("Midterm", firstDate)],
      [found("Midterm", "2026-11-09")],
    );
    expect(answers[1].result.moves).toHaveLength(1);
    expect(added.result.moves).toEqual([]);
  });

  it("drops a question when a later request disagrees", () => {
    const saved = [savedDoc("m1", "Midterm", "2026-11-02")];
    const nov9 = [found("Midterm", "2026-11-09")];
    expect(upload(saved, nov9, [found("Midterm", "2026-11-16")]).added.result.moves).toEqual([]);
    expect(upload(saved, [found("Midterm", "2026-11-02")], nov9).added.result.moves).toEqual([]);
  });

  it("asks about moves from both requests, in date order", () => {
    const { added } = upload(
      [savedDoc("m1", "Midterm", "2026-11-02"), savedDoc("q1", "Quiz", "2026-10-22")],
      [found("Midterm", "2026-11-09")],
      [found("Quiz", "2026-10-29")],
    );
    expect(added.result.moves?.map(({ id }) => id)).toEqual(["q1", "m1"]);
    expect(added.result.moves?.[0].assignmentName).toBe("Quiz");
  });

  const twoSaved = [savedDoc("m1", "Midterm", "2026-11-02"), savedDoc("q1", "Quiz", "2026-10-22")];

  it("keeps the answer and its counts, and doesn't ask about the same copy again", () => {
    const semester = [...twoSaved];
    const outline = [found("Midterm", "2026-11-09")];
    const first = addAnswer(null, answerOf(save(semester, outline, "r0")));
    const answered = answeredResult(first.result, new Set(["m1"]));
    const added = addAnswer(
      { ...first, result: answered },
      answerOf(save(semester, outline, "r1")),
    );
    expect(added.result.totalAssessments).toBe(0);
    expect(added.result.alreadyThere).toBe(2);
    expect(added.result.moves).toEqual(answered.moves);
    expect(added.result.movesAnswer).toBe(answered.movesAnswer);
  });

  it("asks only about a new move after an answer, and not about the old one later", () => {
    const semester = [...twoSaved];
    const first = addAnswer(null, answerOf(save(semester, [found("Midterm", "2026-11-09")], "a")));
    const answered = { ...first, result: answeredResult(first.result, "kept") };
    const second = addAnswer(
      answered,
      answerOf(save(semester, [found("Quiz", "2026-10-29")], "b")),
    );
    expect(second.result.moves?.map(({ id }) => id)).toEqual(["q1"]);
    expect(second.result.movesAnswer).toBeUndefined();

    const third = addAnswer(second, answerOf(save(semester, [found("Lab 1", "2026-10-30")], "c")));
    expect(third.result.moves?.map(({ id }) => id)).toEqual(["q1"]);
  });
});

describe("sendFiles", () => {
  const files = [file("a", 3 * MB), file("b", 2 * MB), file("c", 2 * MB), file("d", 2 * MB)];
  const five = Array.from({ length: 5 }, (_, i) => file(`${i}.pdf`, MB));
  const answered = (processedFiles: number): UploadOutcome => ({
    status: "success",
    result: { processedFiles, totalAssessments: processedFiles },
  });
  const onProgress = () => {};

  it("sends the next request only once the last has answered", async () => {
    let release: (outcome: UploadOutcome) => void = () => {};
    const send = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
      .mockResolvedValue(answered(1));
    const progress = vi.fn();
    const run = sendFiles(five, null, { send, onProgress: progress });
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    expect(progress).toHaveBeenLastCalledWith({ from: 1, to: 4, total: 5 });
    release(answered(4));
    await run;
    expect(send.mock.calls.map(([batch, filesLeft]) => [batch.length, filesLeft])).toEqual([
      [4, 5],
      [1, 1],
    ]);
    expect(progress).toHaveBeenLastCalledWith({ from: 5, to: 5, total: 5 });
  });

  it("ends with one result when every request is answered", async () => {
    const send = vi.fn().mockResolvedValueOnce(answered(4)).mockResolvedValueOnce(answered(1));
    const run = await sendFiles(five, null, { send, onProgress });
    expect(run.stop).toBeNull();
    expect(run.left).toEqual([]);
    expect(run.added?.result).toMatchObject({ processedFiles: 5, totalAssessments: 5 });
    expect(run.added?.result.filesLeft).toBeUndefined();
  });

  const failure: UploadOutcome = { status: "error", error: "Busy" };

  it("stops at the first failure and keeps what was added", async () => {
    const send = vi.fn().mockResolvedValueOnce(answered(1)).mockResolvedValueOnce(failure);
    const run = await sendFiles(files, null, { send, onProgress });
    expect(send).toHaveBeenCalledTimes(2);
    expect(run.stop).toBe(failure);
    expect(run.left).toEqual(files.slice(1));
    expect(run.added?.result).toMatchObject({ processedFiles: 1, filesLeft: 3 });
  });

  it("changes nothing when the first request fails", async () => {
    const run = await sendFiles(files, null, {
      send: vi.fn().mockResolvedValue(failure),
      onProgress,
    });
    expect(run.added).toBeNull();
    expect(run.left).toEqual(files);
  });

  it("counts both runs once the files left are sent", async () => {
    const send = vi.fn().mockResolvedValueOnce(answered(4)).mockResolvedValueOnce(failure);
    const first = await sendFiles(five, null, { send, onProgress });
    const rest = await sendFiles(first.left, first.added, {
      send: vi.fn().mockResolvedValue(answered(1)),
      onProgress,
    });
    expect(rest.added?.result).toMatchObject({ processedFiles: 5, totalAssessments: 5 });
    expect(rest.added?.result.filesLeft).toBeUndefined();
  });

  it("goes on after a request that read nothing", async () => {
    const send = vi.fn().mockResolvedValueOnce(answered(0)).mockResolvedValueOnce(answered(1));
    const run = await sendFiles(five, null, { send, onProgress });
    expect(send).toHaveBeenCalledTimes(2);
    expect(run.added?.result.processedFiles).toBe(1);
  });
});
