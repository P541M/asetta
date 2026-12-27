import { useCallback, useEffect, useRef } from "react";
import { CircleAlert, CircleCheck, CircleX, CloudUpload, FileText, Loader2 } from "lucide-react";
import { ExtractionResult } from "../../types/upload";
import { cn } from "@/lib/utils";
import { countOf } from "../../utils/text";
import { useSyllabusUpload } from "../../hooks/useSyllabusUpload";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import ApiLimitReachedModal from "../modals/ApiLimitReachedModal";
import CopyrightAgreement from "../forms/CopyrightAgreement";
import FileProgress from "../forms/FileProgress";
import OutlineNotice from "../forms/OutlineNotice";
import UnreadFilesNotice from "../forms/UnreadFilesNotice";
import {
  ACCEPTED_MIME_TYPE,
  MAX_FILE_BYTES,
  MAX_FILES_PER_UPLOAD,
  formatBytes,
} from "../../lib/upload/constants";
import { progressText } from "../../lib/uploadBatches";

interface OnboardingUploadFormProps {
  semesterId: string;
  /** The result as the step holds it. */
  shownResult: ExtractionResult | null;
  onUploadSuccess: (results: ExtractionResult) => void;
  onBusyChange?: (busy: boolean) => void;
}

export function OnboardingUploadForm({
  semesterId,
  shownResult,
  onUploadSuccess,
  onBusyChange,
}: OnboardingUploadFormProps) {
  const {
    files,
    status: uploadStatus,
    canUpload,
    error,
    result,
    unreadFiles,
    progress,
    isPartDone,
    limitModalOpen,
    quota,
    copyrightAgreed,
    isDragActive,
    setCopyrightAgreed,
    onInputChange,
    dropZoneProps,
    upload,
    reset,
    closeLimitModal,
  } = useSyllabusUpload(semesterId, shownResult);

  const handleUpload = useCallback(async () => {
    const result = await upload();
    // An upload nothing was read from leaves the step as it was, to try again or skip
    if (result && result.processedFiles > 0) onUploadSuccess(result);
  }, [upload, onUploadSuccess]);

  // Picked files are read as soon as the terms are agreed to: one start per pick
  const started = useRef<File[] | null>(null);
  useEffect(() => {
    if (!canUpload || uploadStatus !== "idle" || started.current === files) return;
    started.current = files;
    handleUpload();
  }, [canUpload, uploadStatus, files, handleUpload]);

  const waitingForBox = files.length > 0 && uploadStatus === "idle" && !copyrightAgreed;
  const canRetry =
    files.length > 0 && (uploadStatus === "error" || uploadStatus === "rate_limited");
  const canClear =
    waitingForBox || canRetry || (files.length > 0 && uploadStatus === "daily_quota_exceeded");

  const processedFiles = result?.processedFiles ?? 0;
  const unreadNames = new Set(unreadFiles.map(({ name }) => name));
  const message = progress
    ? progressText(progress)
    : processedFiles > 0
      ? `Processed ${countOf(processedFiles, "file")}.`
      : "";
  const isBusy = uploadStatus === "uploading";

  useEffect(() => {
    onBusyChange?.(isBusy);
  }, [isBusy, onBusyChange]);

  return (
    <div className="w-full">
      <CopyrightAgreement
        id="copyright-agreement"
        checked={copyrightAgreed}
        onChange={setCopyrightAgreed}
        className="mb-4"
      />

      <div
        className={cn(
          "relative surface-20 border-2 border-dashed p-8 text-center transition-colors",
          isDragActive ? "border-primary bg-primary/5" : "border-border bg-secondary/30",
          isBusy ? "cursor-not-allowed opacity-75" : "cursor-pointer",
        )}
        {...dropZoneProps}
      >
        <input
          type="file"
          multiple
          accept={ACCEPTED_MIME_TYPE}
          onChange={onInputChange}
          aria-label="Upload course files"
          aria-describedby="onboarding-outline-notice"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          disabled={isBusy}
        />

        {files.length === 0 ? (
          <div>
            <div
              className={cn(
                "mx-auto mb-4 flex size-12 items-center justify-center rounded-full transition-colors",
                isDragActive ? "bg-primary/10" : "bg-secondary",
              )}
            >
              <CloudUpload
                className={cn(
                  "size-6 transition-colors",
                  isDragActive ? "text-primary" : "text-muted-foreground",
                )}
                aria-hidden
              />
            </div>
            <p className="text-item text-foreground">
              <span className="pointer-coarse:hidden">Drop PDFs or click to browse</span>
              <span className="hidden pointer-coarse:inline">Tap to choose PDFs</span>
            </p>
            <p className="mt-3 text-meta text-muted-foreground">
              Up to {MAX_FILES_PER_UPLOAD} PDFs, {formatBytes(MAX_FILE_BYTES)} each
            </p>
          </div>
        ) : (
          <div>
            <h3 className="mb-3 text-item text-foreground">
              {isPartDone ? "Still to upload" : "Selected files"} ({files.length})
            </h3>
            <div className="space-y-2">
              {files.map((file, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-3 rounded-card card-p-3 bg-secondary/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 text-left">
                      <p className="truncate text-body font-medium text-foreground">{file.name}</p>
                      <p className="text-meta text-muted-foreground">{formatBytes(file.size)}</p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {progress ? (
                      <FileProgress index={index} progress={progress} />
                    ) : uploadStatus === "success" && !unreadNames.has(file.name) ? (
                      <CircleCheck className="size-5 text-success" aria-hidden />
                    ) : uploadStatus !== "idle" && !isPartDone ? (
                      <CircleX className="size-5 text-destructive" aria-hidden />
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <OutlineNotice id="onboarding-outline-notice" />

      {message && (
        <Alert className="mt-4">
          {isBusy ? (
            <Loader2 className="motion-safe:animate-spin" aria-hidden />
          ) : (
            <CircleCheck aria-hidden />
          )}
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <UnreadFilesNotice files={unreadFiles} className="mt-4" />

      {error && (
        <Alert variant="destructive" className="mt-4">
          <CircleAlert aria-hidden />
          <AlertDescription>
            {error}
            {canRetry && (
              <div className="mt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleUpload}
                  disabled={!canUpload}
                  className="text-destructive"
                >
                  Try again
                </Button>
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {canClear && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {waitingForBox && (
            <p role="status" className="text-muted-foreground">
              Tick the box above to start.
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={reset}
            className="ml-auto text-muted-foreground"
          >
            Clear files
          </Button>
        </div>
      )}

      {uploadStatus === "success" && (
        <div className="mt-4 flex items-center justify-between gap-3">
          {processedFiles > 0 && !files.some(({ name }) => unreadNames.has(name)) && (
            <p className="flex items-center gap-2 text-body font-medium text-success">
              <CircleCheck className="size-4" aria-hidden />
              Files processed
            </p>
          )}
          <Button type="button" variant="link" size="sm" onClick={reset} className="ml-auto">
            {processedFiles > 0 ? "Upload more files" : "Choose another file"}
          </Button>
        </div>
      )}

      <ApiLimitReachedModal isOpen={limitModalOpen} onClose={closeLimitModal} quota={quota} />
    </div>
  );
}
