import { Loader2 } from "lucide-react";
import type { UploadProgress } from "../../lib/uploadBatches";

/** Where one listed file is while the upload runs; `index` is its place in the list. */
export default function FileProgress({
  index,
  progress,
}: {
  index: number;
  progress: UploadProgress;
}) {
  const place = index + 1;
  if (place < progress.from || place > progress.to) {
    return (
      <span className="text-meta text-muted-foreground">
        {place < progress.from ? "Finished" : "Waiting"}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-meta text-muted-foreground">
      <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
      Processing...
    </span>
  );
}
