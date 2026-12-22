import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";

export const noteExtensions = (placeholder: string) => [
  StarterKit.configure({
    link: { openOnClick: false },
    underline: false,
    listKeymap: false,
    // It adds an empty paragraph after a closing list, so opening a note would save it
    trailingNode: false,
  }),
  Placeholder.configure({ placeholder }),
];
