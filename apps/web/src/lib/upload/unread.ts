import type { UnreadFile, UnreadReason } from "../../types/upload";
import { MAX_FILES_PER_UPLOAD } from "./constants";

/** What the student is told, for one file and for several, in the order the notice lists them. */
const EXPLANATIONS: Record<UnreadReason, { one: string; many: string }> = {
  no_text: {
    one: "This PDF has no text, so it may be a scan. Try a PDF with text you can select, or add its assessments by hand.",
    many: "These PDFs have no text, so they may be scans. Try PDFs with text you can select, or add their assessments by hand.",
  },
  damaged: {
    one: "This PDF couldn't be opened. It may be damaged or need a password. Try another copy, or add its assessments by hand.",
    many: "These PDFs couldn't be opened. They may be damaged or need a password. Try other copies, or add their assessments by hand.",
  },
  try_again: {
    one: "We couldn't add this one just now. Please try it again later.",
    many: "We couldn't add these just now. Please try them again later.",
  },
  not_pdf: {
    one: "This isn't a PDF, so it was left out.",
    many: "These aren't PDFs, so they were left out.",
  },
};

export interface UnreadGroup {
  reason: UnreadReason;
  names: string[];
  /** Files past the ones named: a dropped folder can hold any number that aren't PDFs. */
  unnamed: number;
  explanation: string;
}

/** The files that added nothing, by why, with what to do about each. */
export function unreadGroups(files: readonly UnreadFile[]): UnreadGroup[] {
  return (Object.keys(EXPLANATIONS) as UnreadReason[]).flatMap((reason) => {
    const names = files.filter((file) => file.reason === reason).map(({ name }) => name);
    if (names.length === 0) return [];
    return [
      {
        reason,
        names: names.slice(0, MAX_FILES_PER_UPLOAD),
        unnamed: Math.max(0, names.length - MAX_FILES_PER_UPLOAD),
        explanation: EXPLANATIONS[reason][names.length === 1 ? "one" : "many"],
      },
    ];
  });
}
