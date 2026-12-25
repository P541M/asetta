import { Editor, getMarkRange } from "@tiptap/react";

export interface NoteLink {
  from: number;
  to: number;
  href: string;
}

/**
 * The link the caret or the selection is in, a caret at either end of it included. Null when the
 * selection also covers other text or a second link: there is no one address to edit then.
 */
export function noteLinkAt(state: Editor["state"]): NoteLink | null {
  const { doc, schema, selection } = state;
  const linkMark = schema.marks.link;
  let { from, to } = selection;

  if (selection.$from.sameParent(selection.$to) && selection.$from.parent.inlineContent) {
    // Double-clicking a word on Windows also selects the space after it
    const text = doc.textBetween(from, to, null, "\ufffc");
    const leading = text.length - text.trimStart().length;
    const trailing = text.length - text.trimEnd().length;
    if (leading < text.length) {
      from += leading;
      to -= trailing;
    }
  }

  const range = getMarkRange(doc.resolve(from), linkMark);
  // getMarkRange looks backward from plain text, so confirm it covers the whole selection
  if (!range || range.from > from || range.to < to) return null;

  const mark = doc.nodeAt(range.from)?.marks.find((item) => item.type === linkMark);
  const href = typeof mark?.attrs.href === "string" ? mark.attrs.href : "";

  return { from: range.from, to: range.to, href };
}

/** One chain, so Undo takes it back in one step; the student's own selection is put back. */
function updateNoteLink(
  editor: Editor,
  apply: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>,
): boolean {
  const link = noteLinkAt(editor.state);
  if (!link) return false;

  const { from, to } = editor.state.selection;
  return apply(editor.chain().setTextSelection({ from: link.from, to: link.to }))
    .setTextSelection({ from, to })
    .run();
}

export function changeNoteLink(editor: Editor, href: string): boolean {
  return updateNoteLink(editor, (chain) => chain.setLink({ href }));
}

export function removeNoteLink(editor: Editor): boolean {
  return updateNoteLink(editor, (chain) => chain.unsetLink());
}
