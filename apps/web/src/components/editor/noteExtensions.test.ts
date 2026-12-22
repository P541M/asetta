import { flattenExtensions, getSchema } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { noteExtensions } from "./noteExtensions";

describe("noteExtensions", () => {
  it("keeps the exact set of marks and nodes", () => {
    const schema = getSchema(noteExtensions("Start typing..."));

    expect(Object.keys(schema.marks).sort()).toEqual(["bold", "code", "italic", "link", "strike"]);
    expect(Object.keys(schema.nodes).sort()).toEqual([
      "blockquote",
      "bulletList",
      "codeBlock",
      "doc",
      "hardBreak",
      "heading",
      "horizontalRule",
      "listItem",
      "orderedList",
      "paragraph",
      "text",
    ]);
  });

  it("leaves underline, trailingNode and listKeymap off and includes link once", () => {
    const names = flattenExtensions(noteExtensions("Start typing...")).map((ext) => ext.name);

    expect(names).not.toContain("underline");
    expect(names).not.toContain("trailingNode");
    expect(names).not.toContain("listKeymap");
    expect(names.filter((name) => name === "link")).toHaveLength(1);
  });
});
