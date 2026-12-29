import { Assessment } from "../types/assessment";
import { weightNote } from "./gradeCalculations";

const EVENT_MINUTES = 5;
const REMINDER_MINUTES = 60;
const TRIGGER_MINUTES = REMINDER_MINUTES - EVENT_MINUTES;
const MINUTE_MS = 60 * 1000;

const FEED_HEADER = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Asetta//Calendar//EN",
  "CALSCALE:GREGORIAN",
  "X-WR-CALNAME:Asetta",
  "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
  "X-PUBLISHED-TTL:PT6H",
];

export interface FeedEvent {
  assessment: Assessment;
  dueAt: Date;
}

export function generateICSFile(
  assessments: Assessment[],
  semesterId: string,
  semesterName: string,
  now: Date = new Date(),
): string {
  // DTSTAMP is when the file was made, the same for every event
  const stamp = formatUTCStamp(now);

  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//Asetta//${escapeText(semesterName)} Calendar//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    // Exporters that keep a calendar's identity (Outlook) replace it on a later import
    // only while this stays the same for that semester
    `X-WR-RELCALID:${escapeText(`${semesterId}@asetta.app`)}`,
  ];

  assessments
    .filter((assessment) => !assessment.needsReview)
    .forEach((assessment) => {
      // Five-minute block ending at the deadline so late deadlines (23:59) stay on their due day.
      // Deadlines in the first five minutes after 00:00 start on the previous day.
      // A known moment is written in UTC, so it stays right wherever the calendar is read.
      const { dueAt } = assessment;
      const startDateTime = dueAt
        ? formatUTCStamp(new Date(dueAt.getTime() - EVENT_MINUTES * MINUTE_MS))
        : formatFloatingDateTime(assessment.dueDate, assessment.dueTime, -EVENT_MINUTES);
      const endDateTime = dueAt
        ? formatUTCStamp(dueAt)
        : formatFloatingDateTime(assessment.dueDate, assessment.dueTime);
      const summary = `${assessment.courseName}: ${assessment.assignmentName}`;
      const description = `Weight: ${assessment.weight}%${weightNote(assessment)}\nStatus: ${assessment.status}`;

      icsContent.push(
        ...eventLines({
          id: assessment.id,
          stamp,
          start: startDateTime,
          end: endDateTime,
          summary,
          description,
        }),
      );
    });

  icsContent.push("END:VCALENDAR");

  // Join with CRLF (required by ICS spec), ending the last line too
  return `${icsContent.map(foldLine).join("\r\n")}\r\n`;
}

/**
 * Generates the subscribed calendar feed across every semester, using exact UTC instants.
 * Drops the earliest due events when needed so the finished UTF-8 file stays within `maxBytes`.
 */
export function generateCalendarFeed(events: FeedEvent[], now: Date, maxBytes: number): string {
  const stamp = formatUTCStamp(now);
  const header = `${FEED_HEADER.map(foldLine).join("\r\n")}\r\n`;
  const footer = "END:VCALENDAR\r\n";

  const sorted = events
    .filter(({ assessment }) => !assessment.needsReview)
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());

  let usedBytes = encoder.encode(header).length + encoder.encode(footer).length;
  const keptReversed: string[] = [];

  // Walk from latest to earliest so old deadlines are dropped first when the size cap is hit
  for (let i = sorted.length - 1; i >= 0; i--) {
    const { assessment, dueAt } = sorted[i];
    const summary = `${stripControlChars(assessment.courseName)}: ${stripControlChars(assessment.assignmentName)}`;
    const description = `Weight: ${assessment.weight}%${weightNote(assessment)}`;
    const lines = eventLines({
      id: assessment.id,
      stamp,
      start: formatUTCStamp(new Date(dueAt.getTime() - EVENT_MINUTES * MINUTE_MS)),
      end: formatUTCStamp(dueAt),
      summary,
      description,
    });
    const block = `${lines.map(foldLine).join("\r\n")}\r\n`;
    const blockBytes = encoder.encode(block).length;
    if (usedBytes + blockBytes > maxBytes) break;
    usedBytes += blockBytes;
    keptReversed.push(block);
  }

  keptReversed.reverse();
  return `${header}${keptReversed.join("")}${footer}`;
}

function eventLines({
  id,
  stamp,
  start,
  end,
  summary,
  description,
}: {
  id: string | undefined;
  stamp: string;
  start: string;
  end: string;
  summary: string;
  description: string;
}): string[] {
  // Calendars match re-imported or refreshed events by UID: changing the domain duplicates them
  const uid = `${id}@asetta.app`;
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${escapeText(description)}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    // Relative to DTSTART (EVENT_MINUTES before DTEND), so this fires REMINDER_MINUTES before the deadline
    `TRIGGER:-PT${TRIGGER_MINUTES}M`,
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "END:VALARM",
    "END:VEVENT",
  ];
}

// One stray control character from an uploaded PDF can make a strict calendar app reject the feed
const stripControlChars = (value: string) => value.replace(/(?![\t\n\r])\p{Cc}/gu, "");

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

/**
 * A stored due date and time, plus `addMinutes`, as floating local time ("20261015T235900"),
 * which calendar apps read in the viewer's own zone. The math runs in UTC because floating
 * time has no zone: going through the local zone (parseLocalDateTime) would let a DST gap
 * move it.
 */
function formatFloatingDateTime(dateStr: string, timeStr: string, addMinutes = 0): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hours, minutes] = timeStr.split(":").map(Number);
  const moment = new Date(Date.UTC(year, month - 1, day, hours, minutes + addMinutes));
  return (
    `${pad(moment.getUTCFullYear(), 4)}${pad(moment.getUTCMonth() + 1)}${pad(moment.getUTCDate())}` +
    `T${pad(moment.getUTCHours())}${pad(moment.getUTCMinutes())}00`
  );
}

/** A moment as a UTC stamp ("20261011T160509Z"), the form DTSTAMP requires. */
const formatUTCStamp = (date: Date) =>
  date
    .toISOString()
    .replace(/\.\d{3}/, "")
    .replace(/[-:]/g, "");

/** Escapes a TEXT value (RFC 5545, 3.3.11): backslash, semicolon, comma and newlines. */
const escapeText = (value: string) =>
  value.replace(/[\\;,]/g, (char) => `\\${char}`).replace(/\r\n|\r|\n/g, "\\n");

const encoder = new TextEncoder();
const MAX_LINE_OCTETS = 75;

/**
 * Folds a content line longer than 75 octets (RFC 5545, 3.1): each continuation line
 * starts with a space, and a multi-byte character is never split.
 */
function foldLine(line: string): string {
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;

  const parts: string[] = [];
  let part = "";
  let partOctets = 0;
  // The first line holds 75 octets; continuations hold 74 after their leading space
  let limit = MAX_LINE_OCTETS;
  for (const char of line) {
    const octets = encoder.encode(char).length;
    if (partOctets + octets > limit) {
      parts.push(part);
      part = "";
      partOctets = 0;
      limit = MAX_LINE_OCTETS - 1;
    }
    part += char;
    partOctets += octets;
  }
  parts.push(part);
  return parts.join("\r\n ");
}
