import fs from "node:fs";
import { Readable } from "node:stream";
import type { NextApiRequest } from "next";
import { describe, expect, it } from "vitest";
import { minimalPdf } from "@/test/pdf";
import { formField, formFiles, parseForm, removeTempFiles } from "./form";

describe("parseForm", () => {
  it("reads every file sent under one field name", async () => {
    const cisPdf = minimalPdf(["CIS 3760 Course Outline", "Midterm Exam: November 12"]);
    const biolPdf = minimalPdf(["BIOL 1090 Course Outline", "Lab Report: October 20"]);

    const form = new FormData();
    form.append("semesterId", "fall-2026");
    form.append(
      "files",
      new File([new Uint8Array(cisPdf)], "cis-3760.pdf", { type: "application/pdf" }),
    );
    form.append(
      "files",
      new File([new Uint8Array(biolPdf)], "biol-1090.pdf", { type: "application/pdf" }),
    );

    const encoded = new Response(form);
    const body = Buffer.from(await encoded.arrayBuffer());
    const request = Object.assign(Readable.from([body]), {
      headers: {
        "content-type": encoded.headers.get("content-type") ?? "",
        "content-length": String(body.length),
      },
    }) as unknown as NextApiRequest;

    const tempFiles: string[] = [];
    try {
      const { fields, files } = await parseForm(request, tempFiles);
      expect(formField(fields, "semesterId")).toBe("fall-2026");

      const parsed = formFiles(files);
      expect(parsed.map((file) => file.originalFilename).sort()).toEqual([
        "biol-1090.pdf",
        "cis-3760.pdf",
      ]);

      const expected = new Map<string, Buffer>([
        ["cis-3760.pdf", cisPdf],
        ["biol-1090.pdf", biolPdf],
      ]);
      for (const file of parsed) {
        const sent = expected.get(file.originalFilename ?? "");
        expect(sent).toBeDefined();
        expect(fs.readFileSync(file.filepath).equals(sent!)).toBe(true);
      }

      expect(tempFiles).toHaveLength(2);
    } finally {
      await removeTempFiles(tempFiles);
    }
  });
});
