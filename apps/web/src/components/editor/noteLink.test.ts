import { Editor, JSONContent } from "@tiptap/react";
import { describe, expect, it, vi } from "vitest";
import { noteExtensions } from "./noteExtensions";
import { changeNoteLink, noteLinkAt, removeNoteLink } from "./noteLink";

const A_HREF = "https://a.example";
const B_HREF = "https://b.example";

function linkMark(href: string) {
  return { type: "link", attrs: { href } };
}

function mainDoc(): JSONContent {
  // "see " (1..5) + link("my " 5..8, "site" bold 8..12) + " now" (12..16)
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "see " },
          { type: "text", text: "my ", marks: [linkMark(A_HREF)] },
          { type: "text", text: "site", marks: [linkMark(A_HREF), { type: "bold" }] },
          { type: "text", text: " now" },
        ],
      },
    ],
  };
}

function createEditor(content: JSONContent, onUpdate?: () => void) {
  const editor = new Editor({
    element: null,
    extensions: noteExtensions("Start typing..."),
    content,
    ...(onUpdate ? { onUpdate } : {}),
  });
  // Plugins, undo history included, are only added on mount
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  return editor;
}

describe("noteLinkAt", () => {
  it.each([
    ["left edge", 5, 5],
    ["middle", 7, 7],
    ["bold boundary", 8, 8],
    ["right edge", 12, 12],
    ["partial selection", 6, 10],
    ["link plus trailing space", 5, 13],
  ])("returns the full link range and href for %s", (_label, from, to) => {
    const editor = createEditor(mainDoc());
    editor.commands.setTextSelection({ from, to });

    expect(noteLinkAt(editor.state)).toEqual({ from: 5, to: 12, href: A_HREF });
  });

  it.each([
    ["caret in plain text before link", 2, 2],
    ["caret in plain text after link", 14, 14],
    ["plain text selected right after link", 12, 16],
    ["space selected right after link", 12, 13],
    ["selection spanning plain text and link", 3, 8],
    ["selection spanning link and plain text", 8, 15],
  ])("returns null for %s", (_label, from, to) => {
    const editor = createEditor(mainDoc());
    editor.commands.setTextSelection({ from, to });

    expect(noteLinkAt(editor.state)).toBeNull();
  });

  it("handles two adjacent links with different addresses", () => {
    const editor = createEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "one", marks: [linkMark(A_HREF)] },
            { type: "text", text: "two", marks: [linkMark(B_HREF)] },
          ],
        },
      ],
    });

    editor.commands.setTextSelection({ from: 2, to: 6 });
    expect(noteLinkAt(editor.state)).toBeNull();

    editor.commands.setTextSelection(4);
    expect(noteLinkAt(editor.state)).toEqual({ from: 4, to: 7, href: B_HREF });
  });

  it("returns null for a selection across paragraphs", () => {
    const editor = createEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "first", marks: [linkMark(A_HREF)] }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "second", marks: [linkMark(A_HREF)] }],
        },
      ],
    });

    editor.commands.setTextSelection({ from: 2, to: 10 });
    expect(noteLinkAt(editor.state)).toBeNull();
  });

  it("returns null in an empty document", () => {
    const editor = createEditor({ type: "doc", content: [{ type: "paragraph" }] });
    expect(noteLinkAt(editor.state)).toBeNull();
  });
});

describe("changeNoteLink", () => {
  it.each([
    ["middle caret", 7, 7],
    ["left edge caret", 5, 5],
    ["right edge caret", 12, 12],
    ["partial selection", 6, 10],
  ])(
    "updates the whole link, preserves text, bold and selection, and reverses in one undo from %s",
    (_label, from, to) => {
      const editor = createEditor(mainDoc());
      const before = editor.getJSON();
      editor.commands.setTextSelection({ from, to });

      expect(changeNoteLink(editor, B_HREF)).toBe(true);
      expect(editor.state.selection.from).toBe(from);
      expect(editor.state.selection.to).toBe(to);
      expect(noteLinkAt(editor.state)).toEqual({ from: 5, to: 12, href: B_HREF });

      const nodes = editor.getJSON().content?.[0]?.content ?? [];
      expect(nodes).toMatchObject([
        { type: "text", text: "see " },
        { type: "text", text: "my ", marks: [{ type: "link", attrs: { href: B_HREF } }] },
        {
          type: "text",
          text: "site",
          marks: [{ type: "link", attrs: { href: B_HREF } }, { type: "bold" }],
        },
        { type: "text", text: " now" },
      ]);
      expect(nodes[0].marks).toBeUndefined();
      expect(nodes[3].marks).toBeUndefined();

      expect(editor.commands.undo()).toBe(true);
      expect(editor.getJSON()).toEqual(before);
    },
  );

  it("makes no update and adds no undo step when saving the same address", () => {
    const onUpdate = vi.fn();
    const editor = createEditor(mainDoc(), onUpdate);
    editor.commands.setTextSelection(7);

    expect(changeNoteLink(editor, A_HREF)).toBe(true);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(editor.can().undo()).toBe(false);
  });

  it("rejects a disallowed protocol and leaves the document unchanged", () => {
    const editor = createEditor(mainDoc());
    const before = editor.getJSON();
    editor.commands.setTextSelection(7);

    expect(changeNoteLink(editor, "javascript:alert(1)")).toBe(false);
    expect(editor.getJSON()).toEqual(before);
  });

  it("returns false when the caret is outside a link", () => {
    const editor = createEditor(mainDoc());
    editor.commands.setTextSelection(2);

    expect(changeNoteLink(editor, B_HREF)).toBe(false);
  });

  it("changes only the caret link when another link is in the same paragraph", () => {
    const editor = createEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "first", marks: [linkMark(A_HREF)] },
            { type: "text", text: " and " },
            { type: "text", text: "second", marks: [linkMark(A_HREF)] },
          ],
        },
      ],
    });
    editor.commands.setTextSelection(3);

    expect(changeNoteLink(editor, B_HREF)).toBe(true);
    expect(editor.getJSON().content?.[0]?.content).toMatchObject([
      { type: "text", text: "first", marks: [{ type: "link", attrs: { href: B_HREF } }] },
      { type: "text", text: " and " },
      { type: "text", text: "second", marks: [{ type: "link", attrs: { href: A_HREF } }] },
    ]);
  });
});

describe("removeNoteLink", () => {
  it.each([
    ["middle caret", 7, 7],
    ["left edge caret", 5, 5],
    ["right edge caret", 12, 12],
    ["partial selection", 6, 10],
  ])(
    "removes the link mark, preserves text, bold and selection, and reverses in one undo from %s",
    (_label, from, to) => {
      const editor = createEditor(mainDoc());
      const before = editor.getJSON();
      editor.commands.setTextSelection({ from, to });

      expect(removeNoteLink(editor)).toBe(true);
      expect(editor.state.selection.from).toBe(from);
      expect(editor.state.selection.to).toBe(to);
      expect(noteLinkAt(editor.state)).toBeNull();

      expect(editor.getJSON().content?.[0]?.content).toEqual([
        { type: "text", text: "see my " },
        { type: "text", text: "site", marks: [{ type: "bold" }] },
        { type: "text", text: " now" },
      ]);

      expect(editor.commands.undo()).toBe(true);
      expect(editor.getJSON()).toEqual(before);
    },
  );

  it("leaves another link in the same paragraph untouched", () => {
    const editor = createEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "first", marks: [linkMark(A_HREF)] },
            { type: "text", text: " and " },
            { type: "text", text: "second", marks: [linkMark(B_HREF)] },
          ],
        },
      ],
    });
    editor.commands.setTextSelection(3);

    expect(removeNoteLink(editor)).toBe(true);
    expect(editor.getJSON().content?.[0]?.content).toMatchObject([
      { type: "text", text: "first and " },
      { type: "text", text: "second", marks: [{ type: "link", attrs: { href: B_HREF } }] },
    ]);
  });

  it("returns false when the caret is outside a link", () => {
    const editor = createEditor(mainDoc());
    editor.commands.setTextSelection(2);

    expect(removeNoteLink(editor)).toBe(false);
  });
});
