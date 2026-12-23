const FONT_OBJECT = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

function textStream(lines: string[]): string {
  const escape = (text: string) => text.replace(/[\\()]/g, (c) => `\\${c}`);
  return ["BT", "/F1 11 Tf", "14 TL", "50 780 Td"]
    .concat(
      lines.map((line) => `(${escape(line)}) Tj T*`),
      "ET",
    )
    .join("\n");
}

/**
 * A minimal one-page PDF with the given lines of text, about 700 bytes: small enough that Node
 * reads it back from disk as a slice of a shared buffer, the case `lib/upload/pdfText.ts` handles.
 */
export const minimalPdf = (lines: string[]): Buffer =>
  buildPdf([textStream(lines)], (id) => `/Font << /F1 ${id} 0 R >>`, FONT_OBJECT);

/**
 * A multi-page PDF with the given lines on each page. A `null` entry lists a page object that is
 * not in the file, so reading that page fails while the others stay valid.
 */
export const multiPagePdf = (pages: (string[] | null)[]): Buffer =>
  buildPdf(
    pages.map((lines) => (lines === null ? null : textStream(lines))),
    (id) => `/Font << /F1 ${id} 0 R >>`,
    FONT_OBJECT,
  );

/** A one-page PDF as a scanner makes it: the page is a picture (here one gray pixel), with no text. */
export const scannedPdf = (): Buffer =>
  buildPdf(
    ["q 612 0 0 792 0 0 cm /Im1 Do Q"],
    (id) => `/XObject << /Im1 ${id} 0 R >>`,
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x80\nendstream",
  );

/** Pages that draw each non-null stream with a shared trailing resource object. */
function buildPdf(
  streams: (string | null)[],
  resourcesFor: (resourceObjectId: number) => string,
  resourceObject: string,
): Buffer {
  const presentPages = streams.filter((stream) => stream !== null).length;
  const resourceObjectId = 3 + presentPages * 2;
  const resources = resourcesFor(resourceObjectId);
  const kids: string[] = [];
  const pageObjects: string[] = [];
  let nextId = 3;
  let missingId = resourceObjectId + 1;

  for (const stream of streams) {
    if (stream === null) {
      kids.push(`${missingId++} 0 R`);
      continue;
    }
    const pageId = nextId;
    const contentId = nextId + 1;
    nextId += 2;
    kids.push(`${pageId} 0 R`);
    pageObjects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << ${resources} >> >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${streams.length} >>`,
    ...pageObjects,
    resourceObject,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Memory of its own: Buffer.from would hand back a slice of Node's shared pool
  const out = Buffer.alloc(pdf.length);
  out.write(pdf, "latin1");
  return out;
}
