import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { minimalPdf, multiPagePdf, scannedPdf } from "@/test/pdf";
import { hasWords, pdfPages, pdfText } from "./pdfText";

const outline = (code: string) =>
  minimalPdf([`${code} Course Outline`, "Midterm Exam: November 12"]);

describe("hasWords", () => {
  it("is false for a scan's text, and true for an outline's", async () => {
    expect(hasWords(await pdfText(scannedPdf()))).toBe(false);
    expect(hasWords(await pdfText(outline("CIS 3760")))).toBe(true);
  });

  it("reads any alphabet, and no meaning into line breaks and stray marks", () => {
    expect(hasWords("数学 課程")).toBe(true);
    expect(hasWords("\n\n \u0000 . - \n")).toBe(false);
  });
});

describe("pdfText", () => {
  it("reads a PDF under 4 KB, which Node hands over as a slice of a shared buffer", async () => {
    expect(await pdfText(outline("CIS 3760"))).toContain("CIS 3760 Course Outline");
  });

  it("keeps an outline's lines and pages apart", async () => {
    const text = await pdfText(
      multiPagePdf([
        ["CIS 3760 Course Outline", "Midterm Exam: November 12"],
        ["Final Exam: December 14"],
      ]),
    );
    expect(text).toContain("CIS 3760 Course Outline\nMidterm Exam: November 12");
    expect(text).toContain("\n\nFinal Exam: December 14");
  });

  it("leaves the caller's buffer unchanged", async () => {
    const data = outline("CIS 3760");
    const before = Buffer.from(data);
    await pdfText(data);
    expect(data.equals(before)).toBe(true);
  });

  it("rejects bytes that aren't a PDF and an empty file", async () => {
    await expect(pdfText(Buffer.from("not a PDF"))).rejects.toThrow();
    await expect(pdfText(Buffer.alloc(0))).rejects.toThrow();
  });

  it("reads the other pages when one can't be read", async () => {
    const text = await pdfText(
      multiPagePdf([["Page one: CIS 3760"], ["Page two: Final Exam"], null]),
    );
    expect(text).toContain("Page one: CIS 3760");
    expect(text).toContain("Page two: Final Exam");
  });

  it("marks the page that can't be read", async () => {
    const pages = await pdfPages(multiPagePdf([["Page one: CIS 3760"], null]));
    expect(pages[0]).toContain("Page one: CIS 3760");
    expect(pages[1]).toBeNull();
  });

  it("reads each PDF of a shared buffer as itself, not as the bytes around it", async () => {
    const first = outline("CIS 3760");
    const second = outline("MATH 2050");
    // The layout Node gives small files read from disk: slices of one shared buffer
    const shared = Buffer.alloc(first.length + second.length);
    first.copy(shared, 0);
    second.copy(shared, first.length);

    const secondText = await pdfText(shared.subarray(first.length));
    expect(secondText).toContain("MATH 2050");
    expect(secondText).not.toContain("CIS 3760");
    const firstText = await pdfText(shared.subarray(0, first.length));
    expect(firstText).toContain("CIS 3760");
    expect(firstText).not.toContain("MATH 2050");
  });

  describe("small files read at the same time, as the upload route reads them", () => {
    let dir = "";
    beforeAll(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "asetta-pdftext-"));
    });
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

    it("reads each one as itself", async () => {
      const codes = ["CIS 3760", "MATH 2050", "HIST 1010"];
      codes.forEach((code, i) => fs.writeFileSync(path.join(dir, `${i}.pdf`), outline(code)));
      const texts = await Promise.all(
        codes.map((_, i) => pdfText(fs.readFileSync(path.join(dir, `${i}.pdf`)))),
      );
      for (const [i, code] of codes.entries()) {
        expect(texts[i]).toContain(code);
        for (const other of codes.filter((c) => c !== code)) expect(texts[i]).not.toContain(other);
      }
    });
  });
});
