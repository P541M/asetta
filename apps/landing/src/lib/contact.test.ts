import type { NextApiRequest, NextApiResponse } from "next";
import type { SendMailOptions } from "nodemailer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTACT_EMAIL } from "@/lib/site";

interface CapturedMail {
  options: SendMailOptions;
  raw: string;
  envelope: { from: string | false; to: string[] };
}

const { sent } = vi.hoisted(() => ({
  sent: [] as CapturedMail[],
}));

vi.mock("nodemailer", async () => {
  const actual = await vi.importActual<typeof import("nodemailer")>("nodemailer");
  return {
    default: {
      createTransport: () => {
        // streamTransport renders the message in memory so tests never open a network connection.
        const stream = actual.default.createTransport({ streamTransport: true, buffer: true });
        return {
          sendMail: async (options: SendMailOptions) => {
            const info = await stream.sendMail(options);
            sent.push({
              options,
              raw: info.message.toString(),
              envelope: info.envelope,
            });
            return info;
          },
        };
      },
    },
  };
});

const { default: handler } = await import("@/pages/api/contact");

const SENDER_EMAIL = "sender@example.test";
let requestCount = 0;

interface SubmitInput {
  name?: string;
  email?: string;
  message?: string;
}

async function submit(input: SubmitInput = {}) {
  requestCount += 1;
  let statusCode = 0;

  const req = {
    method: "POST",
    body: {
      name: input.name ?? "Sam",
      email: input.email ?? "sam@school.edu",
      message: input.message ?? "Hello there",
      website: "",
    },
    headers: {
      "x-forwarded-for": `198.51.100.${requestCount}`,
      "user-agent": "vitest",
    },
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as NextApiRequest;

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    },
    setHeader() {
      return this;
    },
  } as unknown as NextApiResponse;

  await handler(req, res);
  return { status: statusCode, mail: sent[sent.length - 1] };
}

function headerLines(raw: string): string[] {
  const [headerBlock] = raw.split(/\r?\n\r?\n/, 1);
  return headerBlock.split(/\r?\n/);
}

beforeEach(() => {
  sent.length = 0;
  vi.stubEnv("EMAIL_USER", SENDER_EMAIL);
  vi.stubEnv("EMAIL_PASS", "app-password");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("contact API handler", () => {
  it("sets Reply-To to the submitter while keeping from and envelope.to unchanged", async () => {
    const result = await submit({ email: "sam@school.edu" });

    expect(result.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(headerLines(result.mail.raw)).toContain("Reply-To: sam@school.edu");
    expect(result.mail.envelope.to).toEqual([CONTACT_EMAIL]);
    expect(result.mail.options.from).toBe(SENDER_EMAIL);
  });

  it.each([
    ["a,b@school.edu", 'Reply-To: <"a,b"@school.edu>'],
    ["x@school.edu,evil.test", "Reply-To: <x@school.edu,evil.test>"],
    ["<sam@school.edu>", "Reply-To: sam@school.edu"],
  ])("keeps odd accepted address %s in a single Reply-To header", async (email, expectedHeader) => {
    const result = await submit({ email });

    expect(result.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(result.mail.options.replyTo).toEqual({ name: "", address: email });
    expect(result.mail.envelope.to).toEqual([CONTACT_EMAIL]);

    const lines = headerLines(result.mail.raw);
    const replyToLines = lines.filter((line) => /^reply-to:/i.test(line));
    expect(replyToLines).toEqual([expectedHeader]);
    expect(lines.some((line) => /^(bcc|cc):/i.test(line))).toBe(false);
  });

  it.each([
    "sam@school.edu\nmore@school.edu",
    "sam@school.edu\r\nBcc: evil@school.edu",
    "sam@school.edu, eve@school.edu",
  ])("rejects invalid email %j without sending", async (email) => {
    const result = await submit({ email });

    expect(result.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it.each([
    ["LF", "Hi,\n\nI need:\n- grades\n- dates"],
    ["CRLF", "Hi,\r\n\r\nI need:\r\n- grades\r\n- dates"],
    ["lone CR", "Hi,\r\rI need:\r- grades\r- dates"],
  ])("converts %s line breaks to <br> in HTML", async (_label, message) => {
    const result = await submit({ message });

    expect(result.status).toBe(200);
    expect(result.mail.options.html).toContain(
      'white-space: pre-wrap;">Hi,<br><br>I need:<br>- grades<br>- dates</p>',
    );
  });

  it("escapes HTML in the message before converting line breaks and preserves raw text", async () => {
    const message = '<b>bold</b>\n<br> & "quotes"';
    const result = await submit({ message });

    expect(result.status).toBe(200);
    expect(result.mail.options.html).toContain(
      "&lt;b&gt;bold&lt;/b&gt;<br>&lt;br&gt; &amp; &quot;quotes&quot;",
    );
    expect(result.mail.options.html).not.toContain("<b>");
    expect(result.mail.options.text).toContain(message);
  });
});
