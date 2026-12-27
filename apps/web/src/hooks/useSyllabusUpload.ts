import { useCallback, useEffect, useState } from "react";
import type React from "react";
import { useAuth } from "../contexts/AuthContext";
import { ExtractionResult, UnreadFile, UploadStatus } from "../types/upload";
import { uploadSummary } from "../lib/upload/alreadyThere";
import { RETRY_AFTER_SECONDS } from "../lib/upload/constants";
import { auth } from "../lib/firebase";
import { sendFiles, type UploadedSoFar, type UploadProgress } from "../lib/uploadBatches";
import {
  failedUpload,
  parseUploadResponse,
  pdfSelection,
  postUploadForm,
  uploadOutcome,
  type UploadOutcome,
  type UploadStop,
} from "../lib/uploadClient";

const NOT_SENT = "The upload didn't go through. Check your connection and try again.";
const SIGNED_OUT = "You're signed out. Sign in and upload the files again.";

/**
 * The state and actions both upload forms share (the Add tab's and onboarding's); each keeps its
 * own markup. The listed PDFs live here and are what an upload sends: the file input only picks,
 * and is emptied after each pick so the same file can be picked again. `shownResult` is the result
 * as the page holds it, when the page keeps its own copy (onboarding): the student's answer about
 * moves is in that one.
 */
export function useSyllabusUpload(semesterId: string, shownResult?: ExtractionResult | null) {
  const { user } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [leftOut, setLeftOut] = useState<UnreadFile[]>([]);
  const [pickError, setPickError] = useState("");
  // Set while files are sent
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [ended, setEnded] = useState<{ stop: UploadStop | null } | null>(null);
  const [added, setAdded] = useState<UploadedSoFar | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [copyrightAgreed, setCopyrightAgreed] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);

  const uploading = progress !== null;
  const stop = ended?.stop ?? null;
  const status: UploadStatus = uploading
    ? "uploading"
    : ended
      ? (stop?.status ?? "success")
      : "idle";
  // Nothing is sent twice: not during an upload, not after a success, not past the day's limit
  const canUpload =
    user !== null &&
    files.length > 0 &&
    copyrightAgreed &&
    (status === "idle" || status === "error" || status === "rate_limited");

  const select = (picked: File[]) => {
    const selection = pdfSelection(picked);
    if (!selection || uploading) return;
    // A refused pick changes nothing else, so files a success already sent stay out of the list
    if ("error" in selection) {
      setPickError(selection.error);
      if (selection.clearList) {
        setFiles([]);
        setLeftOut([]);
      }
      return;
    }
    // New files start over, whatever the last upload ended in
    setAdded(null);
    setEnded(null);
    setPickError("");
    setFiles(selection.files);
    setLeftOut(selection.leftOut);
  };

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    select(Array.from(e.target.files ?? []));
    e.target.value = "";
  };

  const dropZoneProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragActive(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // dragleave also fires when the pointer moves onto a child; only leaving the zone counts
      const rect = e.currentTarget.getBoundingClientRect();
      const { clientX: x, clientY: y } = e;
      if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
        setIsDragActive(false);
      }
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragActive(false);
      select(Array.from(e.dataTransfer.files));
    },
  };

  /** The result so far, when at least one request of this run was answered. */
  const upload = async (): Promise<ExtractionResult | null> => {
    if (!user || !canUpload) return null;

    setPickError("");
    setEnded(null);

    const send = async (batch: File[], filesLeft: number): Promise<UploadOutcome> => {
      // The next request must not go out for an account that just signed out in this browser
      if (auth.currentUser?.uid !== user.uid) return failedUpload(SIGNED_OUT);
      try {
        const response = await postUploadForm(user, semesterId, batch, filesLeft);
        return uploadOutcome(await parseUploadResponse(response), new Date());
      } catch (err) {
        console.error("Upload error:", err);
        return failedUpload(NOT_SENT);
      }
    };
    // Only a result with files read in it was ever handed to the page
    const before =
      added && shownResult && added.result.processedFiles > 0
        ? { ...added, result: shownResult }
        : added;
    const run = await sendFiles(files, before, { send, onProgress: setProgress });

    setProgress(null);
    setEnded({ stop: run.stop });
    if (run.added && run.left.length < files.length) {
      setAdded(run.added);
      if (run.stop) setFiles(run.left);
      // One dialog at a time: the result says why it stopped, a limit included
      setResultOpen(true);
      return run.added.result;
    }
    if (run.stop && "limit" in run.stop && run.stop.limit) setLimitModalOpen(true);
    return null;
  };

  // Closing the tab would drop the files that are still to be sent
  useEffect(() => {
    if (!progress || progress.to >= progress.total) return;
    const warn = (event: BeforeUnloadEvent) => {
      // Signing out loads the next page by itself, and must not be held up
      if (auth.currentUser?.uid === user?.uid) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [progress, user]);

  // Clearing the files left keeps what the upload already added, and its open question
  const reset = () => {
    setFiles([]);
    setLeftOut([]);
    setPickError("");
    setEnded(null);
    if (status === "success") setAdded(null);
    setResultOpen(false);
    setLimitModalOpen(false);
    setCopyrightAgreed(false);
  };

  const answerMoves = useCallback((asked: ExtractionResult, answered: ExtractionResult) => {
    setAdded((current) => (current?.result === asked ? { ...current, result: answered } : current));
  }, []);

  const result = uploading ? null : (added?.result ?? null);

  return {
    files,
    status,
    canUpload,
    message: result?.processedFiles ? uploadSummary(result) : "",
    error: pickError || (stop?.error ?? ""),
    result,
    /** The picked files that added nothing or, before the upload, won't be sent. */
    unreadFiles: uploading
      ? leftOut
      : [...(added?.unreadFiles ?? []), ...(stop?.unreadFiles ?? []), ...leftOut],
    progress,
    /** The list holds what is left of an upload that added some of its files. */
    isPartDone: added !== null && status !== "success",
    resultOpen,
    retryAfter: stop?.status === "rate_limited" ? stop.retryAfter : RETRY_AFTER_SECONDS,
    limitModalOpen,
    quota: stop && "limit" in stop ? (stop.limit?.quota ?? null) : null,
    copyrightAgreed,
    isDragActive,
    setCopyrightAgreed,
    onInputChange,
    dropZoneProps,
    upload,
    reset,
    answerMoves,
    closeResult: () => setResultOpen(false),
    closeLimitModal: () => setLimitModalOpen(false),
  };
}
