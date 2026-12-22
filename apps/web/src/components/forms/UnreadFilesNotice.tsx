import { CircleAlert } from "lucide-react";
import { UnreadFile } from "../../types/upload";
import { unreadGroups } from "../../lib/upload/unread";
import { Alert, AlertDescription } from "../ui/alert";

/** Names the files an upload got nothing from, and says why and what to do; nothing without any. */
export default function UnreadFilesNotice({
  files,
  className,
}: {
  files: UnreadFile[];
  className?: string;
}) {
  const groups = unreadGroups(files);
  if (groups.length === 0) return null;
  // Leaving out a file that isn't a PDF is no failure
  const failed = groups.some(({ reason }) => reason !== "not_pdf");

  return (
    <Alert variant={failed ? "destructive" : "default"} className={className}>
      <CircleAlert aria-hidden />
      <AlertDescription className="space-y-3">
        {groups.map(({ reason, names, unnamed, explanation }) => (
          <div key={reason}>
            <ul className="font-semibold wrap-anywhere">
              {names.map((name, index) => (
                <li key={index}>{name}</li>
              ))}
              {unnamed > 0 && <li>and {unnamed} more</li>}
            </ul>
            <p>{explanation}</p>
          </div>
        ))}
      </AlertDescription>
    </Alert>
  );
}
