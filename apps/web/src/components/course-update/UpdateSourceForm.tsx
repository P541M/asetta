import { useId } from "react";
import { CircleAlert, CloudUpload } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CourseUpdate } from "../../hooks/useCourseUpdate";
import {
  ACCEPTED_MIME_TYPE,
  formatBytes,
  MAX_FILE_BYTES,
  MAX_FILES_PER_DAY,
} from "../../lib/upload/constants";
import { uploadLimitResetText, type UploadStop } from "../../lib/uploadClient";
import type { UpdateSource } from "../../types/courseUpdate";
import CopyrightAgreement from "../forms/CopyrightAgreement";
import OutlineNotice from "../forms/OutlineNotice";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import RateLimitNotice from "../ui/RateLimitNotice";
import { Textarea } from "../ui/textarea";

const SOURCES: { value: UpdateSource; label: string }[] = [
  { value: "outline", label: "New outline" },
  { value: "message", label: "Message" },
];

interface UpdateSourceFormProps {
  update: CourseUpdate;
  stop: UploadStop | null;
}

/** What the student has: a new outline as a PDF, or what the professor wrote. */
const UpdateSourceForm = ({ update, stop }: UpdateSourceFormProps) => {
  const { kind, file, text, agreed } = update;
  const id = useId();
  const noticeId = `${id}-notice`;
  const hintId = `${id}-hint`;
  const textId = `${id}-text`;

  const hasSource = kind === "outline" ? file !== null : text.trim() !== "";
  const isLimitReached = stop?.status === "daily_quota_exceeded";
  const isBusy = stop?.status === "rate_limited";

  const renderStop = () => {
    if (!stop) return null;
    if (stop.status === "rate_limited") {
      return (
        <RateLimitNotice
          onRetry={update.read}
          retryAfter={stop.retryAfter}
          autoRetry={agreed && hasSource}
        />
      );
    }
    const quota = stop.limit?.quota;
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        {quota ? (
          <>
            <AlertTitle>Daily upload limit</AlertTitle>
            <AlertDescription>
              You&apos;ve used all {MAX_FILES_PER_DAY} uploads for today.{" "}
              {uploadLimitResetText(quota.resetsAt, new Date())}.
            </AlertDescription>
          </>
        ) : (
          <AlertDescription className="wrap-anywhere">{stop.error}</AlertDescription>
        )}
      </Alert>
    );
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void update.read();
      }}
    >
      <p className="text-body text-muted-foreground">
        Upload the new outline, or paste what your professor wrote. You&apos;ll see what&apos;s
        different first. Nothing changes until you say so.
      </p>

      <CopyrightAgreement id={`${id}-agree`} checked={agreed} onChange={update.setAgreed} />

      <div
        role="radiogroup"
        aria-label="What you have"
        className="grid grid-cols-2 rounded-control control-p-1 bg-secondary"
      >
        {SOURCES.map(({ value, label }) => (
          <label
            key={value}
            className={cn(
              "relative flex min-h-11 cursor-pointer items-center justify-center rounded-part text-body font-medium transition-colors sm:min-h-9",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              // dark: override justified: in dark the card is darker than this track, so a
              // bg-card segment would read as a hole instead of the raised choice
              kind === value
                ? "bg-card text-foreground shadow-sm dark:bg-foreground/15"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <input
              type="radio"
              name={`${id}-source`}
              value={value}
              checked={kind === value}
              onChange={() => update.setKind(value)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>

      <div>
        {kind === "outline" ? (
          <div className="relative rounded-card border-2 border-dashed border-border bg-secondary/30 p-6 text-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
            {/* `multiple` so that several are refused in words rather than ignored */}
            <input
              type="file"
              multiple
              accept={ACCEPTED_MIME_TYPE}
              onChange={(e) => {
                update.chooseFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
              aria-label="New outline, PDF"
              aria-describedby={`${hintId} ${noticeId}`}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <CloudUpload className="mx-auto mb-3 size-6 text-muted-foreground" aria-hidden />
            <p className="text-item text-foreground">
              <span className="pointer-coarse:hidden">Drop the PDF or click to browse</span>
              <span className="hidden pointer-coarse:inline">Tap to choose the PDF</span>
            </p>
            {file && (
              <p className="mt-1 text-body font-medium text-foreground wrap-anywhere">
                {file.name} ({formatBytes(file.size)})
              </p>
            )}
            <p id={hintId} className="mt-1 text-body text-muted-foreground">
              One PDF, up to {formatBytes(MAX_FILE_BYTES)}. It&apos;s deleted once it&apos;s read.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor={textId}>Your professor&apos;s message</Label>
            {/* No maxLength: it would cut a long paste without saying so */}
            <Textarea
              id={textId}
              value={text}
              onChange={(e) => update.setText(e.target.value)}
              autoComplete="off"
              aria-describedby={`${hintId} ${noticeId}`}
            />
            <p id={hintId} className="text-body text-muted-foreground">
              If you have the whole new outline, upload that instead: a message is only checked for
              the work it names.
            </p>
          </div>
        )}
        <OutlineNotice id={noticeId} />
        <p className="mt-1 text-center text-meta text-muted-foreground">
          This counts as one of your {MAX_FILES_PER_DAY} uploads a day.
        </p>
      </div>

      {renderStop()}

      {hasSource && !agreed && (
        <p className="text-body text-muted-foreground">Tick the box above to go on.</p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={update.close}>
          Cancel
        </Button>
        <Button type="submit" disabled={!hasSource || !agreed || isBusy || isLimitReached}>
          Find changes
        </Button>
      </div>
    </form>
  );
};

export default UpdateSourceForm;
