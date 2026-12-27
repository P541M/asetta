import { getDocumentProxy } from "unpdf";

type PdfDocument = Awaited<ReturnType<typeof getDocumentProxy>>;

async function pageText(pdf: PdfDocument, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const { items } = await page.getTextContent();
  return items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("");
}

/**
 * The text of each page of an uploaded PDF, null for a page that can't be read. PDF.js refuses a Node Buffer, and it takes over the memory it is
 * given: `fs.readFileSync` returns a small file as a slice of a buffer other files share, so only a
 * copy that owns exactly the file's bytes is safe to hand over. Rejects when the PDF can't be opened
 * (damaged, or it needs a password).
 */
export async function pdfPages(data: Buffer): Promise<(string | null)[]> {
  // PDF.js logs a warning for every oddity it recovers from; a PDF it can't open still rejects.
  const pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 });
  try {
    const pages: (string | null)[] = [];
    // One page at a time: all at once holds every page of a long PDF in memory
    for (let n = 1; n <= pdf.numPages; n++) {
      // A page that can't be read doesn't cost the student the others
      pages.push(await pageText(pdf, n).catch(() => null));
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export const pdfText = async (data: Buffer): Promise<string> =>
  (await pdfPages(data)).map((page) => page ?? "").join("\n\n");

/** Whether a PDF's text says anything: a scan's pages are pictures, and give only line breaks. */
export const hasWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);
