import { describe, expect, it } from "vitest";
import type { UnreadFile } from "../../types/upload";
import { MAX_FILES_PER_UPLOAD } from "./constants";
import { unreadGroups } from "./unread";

const file = (name: string, reason: UnreadFile["reason"]): UnreadFile => ({ name, reason });

describe("unreadGroups", () => {
  it("is empty when every file was read", () => {
    expect(unreadGroups([])).toEqual([]);
  });

  it("names each file under its own reason, the ones to act on first", () => {
    const groups = unreadGroups([
      file("notes.docx", "not_pdf"),
      file("scan.pdf", "no_text"),
      file("broken.pdf", "damaged"),
      file("busy.pdf", "try_again"),
      file("scan 2.pdf", "no_text"),
    ]);
    expect(groups.map(({ reason, names }) => [reason, names])).toEqual([
      ["no_text", ["scan.pdf", "scan 2.pdf"]],
      ["damaged", ["broken.pdf"]],
      ["try_again", ["busy.pdf"]],
      ["not_pdf", ["notes.docx"]],
    ]);
  });

  it("says why a scan gave nothing and what to do, for one and for several", () => {
    const [one] = unreadGroups([file("a.pdf", "no_text")]);
    expect(one.explanation).toContain("This PDF has no text");
    expect(one.explanation).toContain("scan");
    expect(one.explanation).toContain("by hand");
    const [several] = unreadGroups([file("a.pdf", "no_text"), file("b.pdf", "no_text")]);
    expect(several.explanation).toContain("These PDFs have no text");
  });

  it("names every file of a full upload, and counts the rest of a dropped folder", () => {
    const names = (count: number) =>
      Array.from({ length: count }, (_, i) => file(`${i}.png`, "not_pdf"));
    expect(unreadGroups(names(MAX_FILES_PER_UPLOAD))[0].unnamed).toBe(0);
    const [group] = unreadGroups(names(MAX_FILES_PER_UPLOAD + 3));
    expect(group.names).toHaveLength(MAX_FILES_PER_UPLOAD);
    expect(group.unnamed).toBe(3);
  });
});
