import { cleanWording } from "./normalize";

/** Longest passage shown on a line; anything longer is cut. */
export const MAX_WORDS_LENGTH = 240;

/**
 * Compares what was written, not how it was laid out: a PDF's text loses and gains spaces between
 * columns, and quotes and hyphens come in several shapes.
 */
const squash = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\s\p{Cc}\p{Cf}\p{Cs}]+/gu, "");

/** Gives back a passage cleaned for the screen when it is really in the source, else "". */
export function wordsFrom(source: string): (passage: unknown) => string {
  const inSource = squash(source);
  return (passage) => {
    if (typeof passage !== "string") return "";
    const wanted = squash(passage);
    // A letter or two is in any text
    if ((wanted.match(/[\p{L}\p{N}]/gu) ?? []).length < 3 || !inSource.includes(wanted)) return "";
    return cleanWording(passage, MAX_WORDS_LENGTH);
  };
}
