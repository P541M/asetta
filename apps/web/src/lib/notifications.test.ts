import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Doc, fakeRecords, fakeStudent, runTime } from "@/test/reminders";

// nodemailer is replaced by a fake Gmail, so nothing here opens a connection.
const { login, sendMail } = vi.hoisted(() => ({ login: vi.fn(), sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ verify: login, sendMail, close: vi.fn() }) },
}));

// A whole run asks firebase-admin for its database; each test puts its own here.
const admin = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("./firebase-admin", () => ({ getAdmin: async () => ({}) }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  getFirestore: () => admin.db,
}));

const { checkAndSendNotifications } = await import("./notifications");

/** Everything one run reads and writes: `count` students, each due one reminder at `runTime(0)`. */
function fakeStudents(count: number, readErrors: Record<string, Error> = {}) {
  const { db: recordsDb } = fakeRecords();
  const nextReminderAt = new Map(
    Array.from({ length: count }, (_, index) => [`s${index + 1}`, runTime(0)]),
  );
  const savedRuns: unknown[] = [];

  const result = (docs: unknown[]) => ({ size: docs.length, docs });

  const collections: Record<string, unknown> = {
    // The one-time step and the day's sweep are already done
    migrations: {
      doc: () => ({
        create: async () => {
          throw Object.assign(new Error("Already exists"), { code: 6 });
        },
      }),
    },
    cronRuns: {
      doc: () => ({
        get: async () => ({ get: () => runTime(0) }),
        set: async (changes: Doc) => savedRuns.push(changes.lastRun),
      }),
    },
    users: {
      where: (_field: string, _operator: string, now: Date) => ({
        get: async () =>
          result(
            [...nextReminderAt]
              .filter(([, at]) => at <= now)
              .map(
                ([uid]) =>
                  fakeStudent(uid, {
                    readError: readErrors[uid],
                    onUpdate: (next) => nextReminderAt.set(uid, next),
                  }).doc,
              ),
          ),
      }),
    },
  };
  admin.db = {
    ...recordsDb,
    collection: (name: string) => collections[name] ?? recordsDb.collection(name),
  };
  return { nextReminderAt, savedRuns };
}

/** The assessments each email listed, in the order the emails went out. */
const emailed = () =>
  sendMail.mock.calls.map(([mail]) =>
    [...String(mail.text).matchAll(/^Lab (\w+)$/gm)].map((m) => m[1]),
  );

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("EMAIL_USER", "sender@example.test");
  vi.stubEnv("EMAIL_APP_PASSWORD", "app-password");
  login.mockReset().mockResolvedValue(true);
  sendMail.mockReset().mockResolvedValue({});
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

describe("checkAndSendNotifications", () => {
  // A pretend clock far from the moment the runs are given, which must not count as elapsed time
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 1, 9, 30));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const emailsTake = (ms: number) =>
    sendMail.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, ms)));

  const runAll = async (now: Date) => {
    const summary = checkAndSendNotifications(now);
    await vi.runAllTimersAsync();
    return summary;
  };

  const students = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => `s${from + index}`);

  it("takes on no new students after 240 seconds, and the next run reaches the ones left", async () => {
    const { nextReminderAt, savedRuns } = fakeStudents(35);
    emailsTake(90_000);

    // Ten at a time, so the third ten start at 180 seconds and are finished at 270
    const summary = await runAll(runTime(0));
    expect(summary).toMatchObject({
      durationMs: 270_000,
      users: 35,
      sent: 30,
      stoppedEarly: true,
      usersLeft: 5,
      userErrors: 0,
      error: null,
    });
    expect(savedRuns).toEqual([summary]);
    expect(emailed().flat()).toEqual(students(1, 30));
    for (const uid of students(31, 35)) expect(nextReminderAt.get(uid)).toEqual(runTime(0));

    sendMail.mockClear();
    expect(await runAll(runTime(1))).toMatchObject({
      users: 5,
      sent: 5,
      stoppedEarly: false,
      usersLeft: 0,
    });
    expect(emailed().flat()).toEqual(students(31, 35));
  });

  it.each([
    [239_999, { sent: 12, stoppedEarly: false, usersLeft: 0 }],
    [240_000, { sent: 10, stoppedEarly: true, usersLeft: 2 }],
  ])("when a place frees up after %i ms, reports %o", async (ms, expected) => {
    fakeStudents(12);
    emailsTake(ms);
    expect(await runAll(runTime(0))).toMatchObject({ users: 12, ...expected });
  });

  it("counts a student whose read throws, leaves their nextReminderAt unchanged, and sends the rest", async () => {
    const { nextReminderAt } = fakeStudents(3, { s2: new Error("Read failed") });

    const summary = await runAll(runTime(0));
    expect(summary).toMatchObject({
      users: 3,
      sent: 2,
      userErrors: 1,
      stoppedEarly: false,
      usersLeft: 0,
      error: null,
    });
    expect(nextReminderAt.get("s2")).toEqual(runTime(0));
    expect(emailed().flat().sort()).toEqual(["s1", "s3"]);
  });
});
