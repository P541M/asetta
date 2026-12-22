import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRecords, fakeStudent, runTime } from "@/test/reminders";
import type { DueReminder } from "./reminderSchedule";

// nodemailer is replaced by a fake Gmail, so nothing here opens a connection.
const { login, sendMail } = vi.hoisted(() => ({ login: vi.fn(), sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ verify: login, sendMail, close: vi.fn() }) },
}));

const { createReminderMailer } = await import("./email");
const { processUser, sendReminders } = await import("./studentReminders");

const reminder = (assessmentId: string): DueReminder => ({
  assessmentId,
  targetDay: "2026-10-19",
  daysUntilDue: 2,
  dueDate: "2026-10-21",
  dueTime: "23:59",
});

const recordId = (assessmentId: string, uid = "u1") => `${uid}_${assessmentId}_2026-10-19`;

const nextMorning = new Date(Date.UTC(2026, 9, 20, 13, 30));

/** One run for one student with these assessments due for a reminder. */
const run = (db: Firestore, now: Date, assessmentIds: string[]) =>
  sendReminders(db, createReminderMailer(), {
    uid: "u1",
    getRecipient: async () => "student@example.test",
    reminders: assessmentIds.map(reminder),
    names: new Map(
      assessmentIds.map((id) => [id, { assessmentTitle: `Lab ${id}`, courseName: "CIS 3760" }]),
    ),
    now,
  });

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

describe("sendReminders", () => {
  it("sends one email for everything due, and nothing when run again", async () => {
    const { db, records } = fakeRecords();
    expect(await run(db, runTime(0), ["a1", "a2", "a3", "a4"])).toEqual({
      status: "sent",
      retry: false,
    });
    expect(await run(db, runTime(1), ["a1", "a2", "a3", "a4"])).toEqual({
      status: "skipped",
      retry: false,
    });
    expect(emailed()).toEqual([["a1", "a2", "a3", "a4"]]);
    for (const id of ["a1", "a2", "a3", "a4"]) {
      expect(records.get(recordId(id))).toMatchObject({
        assessmentId: id,
        assessmentTitle: `Lab ${id}`,
        status: "sent",
        attempts: 1,
      });
    }
  });

  it("sends one email when two runs overlap", async () => {
    const { db } = fakeRecords();
    const outcomes = await Promise.all([
      run(db, runTime(0), ["a1", "a2"]),
      run(db, runTime(0), ["a1", "a2"]),
    ]);
    expect(outcomes).toEqual([
      { status: "sent", retry: false },
      { status: "skipped", retry: true },
    ]);
    expect(emailed()).toEqual([["a1", "a2"]]);
  });

  it("leaves out what was already sent when an assessment comes due later the same day", async () => {
    const { db } = fakeRecords();
    await run(db, runTime(0), ["a1", "a2"]);
    expect(await run(db, runTime(4), ["a1", "a2", "a3"])).toEqual({ status: "sent", retry: false });
    expect(emailed()).toEqual([["a1", "a2"], ["a3"]]);
  });

  it("tries a failed email again in one piece, without repeating what was sent", async () => {
    const { db, records } = fakeRecords();
    await run(db, runTime(0), ["a1"]);
    sendMail.mockClear();

    sendMail.mockRejectedValueOnce(new Error("Mailbox unavailable"));
    expect(await run(db, runTime(1), ["a1", "a2", "a3"])).toEqual({
      status: "failed",
      retry: true,
    });
    for (const id of ["a2", "a3"]) {
      expect(records.get(recordId(id))).toMatchObject({
        status: "failed",
        attempts: 1,
        error: "Mailbox unavailable",
      });
    }
    expect(records.get(recordId("a1"))).toMatchObject({ status: "sent", attempts: 1 });

    expect(await run(db, runTime(2), ["a1", "a2", "a3"])).toEqual({ status: "sent", retry: false });
    expect(emailed()).toEqual([
      ["a2", "a3"],
      ["a2", "a3"],
    ]);
    expect(records.get(recordId("a2"))).toMatchObject({ status: "sent", attempts: 2 });
    expect(records.get(recordId("a2"))).not.toHaveProperty("error");
  });

  it("stops after three tries, and still sends an assessment that has tries left", async () => {
    const { db } = fakeRecords();
    sendMail.mockRejectedValue(new Error("Mailbox unavailable"));
    expect((await run(db, runTime(0), ["a1"])).retry).toBe(true);
    expect((await run(db, runTime(1), ["a1"])).retry).toBe(true);
    expect(await run(db, runTime(2), ["a1"])).toEqual({ status: "failed", retry: false });

    sendMail.mockReset().mockResolvedValue({});
    expect(await run(db, runTime(3), ["a1", "a2"])).toEqual({ status: "sent", retry: false });
    expect(emailed()).toEqual([["a2"]]);
  });

  it("looks again for a reminder another run is busy with", async () => {
    const { db } = fakeRecords({
      [recordId("a1")]: { status: "sending", attempts: 1, lastAttemptAt: runTime(0) },
    });
    expect(await run(db, runTime(0), ["a1", "a2"])).toEqual({ status: "sent", retry: true });
    expect(emailed()).toEqual([["a2"]]);
  });

  it("holds reminders while the email login fails, then sends them once", async () => {
    const { db, records } = fakeRecords();
    login.mockRejectedValue(new Error("Invalid login"));

    // More runs than a reminder has tries
    for (let index = 0; index < 5; index++) {
      expect(await run(db, runTime(index), ["a1", "a2"])).toEqual({ status: "held", retry: true });
    }
    expect(records.size).toBe(0);
    expect(sendMail).not.toHaveBeenCalled();
    expect(login).toHaveBeenCalledTimes(5);

    login.mockResolvedValue(true);
    expect(await run(db, runTime(5), ["a1", "a2"])).toEqual({ status: "sent", retry: false });
    await run(db, runTime(6), ["a1", "a2"]);
    expect(emailed()).toEqual([["a1", "a2"]]);
    expect(records.get(recordId("a1"))).toMatchObject({ status: "sent", attempts: 1 });
  });

  it("leaves the tries a reminder has already used as they were while the login fails", async () => {
    const failed = { status: "failed", attempts: 2, lastAttemptAt: runTime(0) };
    const { db, records } = fakeRecords({ [recordId("a1")]: failed });

    login.mockRejectedValue(new Error("Invalid login"));
    await run(db, runTime(1), ["a1"]);
    expect(records.get(recordId("a1"))).toEqual(failed);

    login.mockResolvedValue(true);
    await run(db, runTime(2), ["a1"]);
    expect(records.get(recordId("a1"))).toMatchObject({ status: "sent", attempts: 3 });
  });

  it("checks no login and looks up no address when everything has gone out, or nothing is due", async () => {
    const { db } = fakeRecords({ [recordId("a1")]: { status: "sent", attempts: 1 } });
    const getRecipient = vi.fn(async () => "student@example.test");
    for (const reminders of [[reminder("a1")], []]) {
      expect(
        await sendReminders(db, createReminderMailer(), {
          uid: "u1",
          getRecipient,
          reminders,
          names: new Map(),
          now: runTime(1),
        }),
      ).toEqual({ status: "skipped", retry: false });
    }
    expect(getRecipient).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
  });
});

describe("processUser", () => {
  const makeAuth = (getUser = vi.fn()) => ({
    auth: { getUser } as unknown as Auth,
    getUser,
  });

  it("sends due reminders and moves nextReminderAt to the next 9:30", async () => {
    const { db } = fakeRecords();
    const { auth } = makeAuth();
    const student = fakeStudent("u1");

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("sent");
    expect(student.updates).toEqual([nextMorning]);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["reminders are off", { emailNotifications: false }],
    ["preferences are invalid", { notificationDaysBefore: 0 }],
  ])("skips without reading semesters or calling Auth when %s", async (_label, userData) => {
    const { db } = fakeRecords();
    const { auth, getUser } = makeAuth();
    const student = fakeStudent("u1", { userData });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("skipped");
    expect(student.semesterReads).toBe(0);
    expect(getUser).not.toHaveBeenCalled();
    expect(student.updates).toEqual([nextMorning]);
  });

  it("retries 20 minutes later when sending fails", async () => {
    const { db } = fakeRecords();
    const { auth } = makeAuth();
    const student = fakeStudent("u1");
    sendMail.mockRejectedValueOnce(new Error("Mailbox unavailable"));

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("failed");
    expect(student.updates).toEqual([new Date(runTime(0).getTime() + 20 * 60_000)]);
  });

  it("retries 20 minutes later when reminders are held", async () => {
    const { db } = fakeRecords();
    const { auth } = makeAuth();
    const student = fakeStudent("u1");
    login.mockRejectedValueOnce(new Error("Invalid login"));

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("held");
    expect(student.updates).toEqual([new Date(runTime(0).getTime() + 20 * 60_000)]);
  });

  it("queries every semester for the due-date range and selected fields, and sends one email", async () => {
    const { db } = fakeRecords();
    const { auth } = makeAuth();
    const student = fakeStudent("u1", {
      userData: { notificationDaysBefore: 2 },
      semesters: [
        [
          {
            id: "a1",
            data: {
              dueDate: "2026-10-21",
              dueTime: "23:59",
              status: "Not started",
              assignmentName: "Lab a1",
              courseName: "CIS 3760",
            },
          },
        ],
        [
          {
            id: "a2",
            data: {
              dueDate: "2026-10-21",
              dueTime: "23:59",
              status: "In progress",
              assignmentName: "Lab a2",
              courseName: "CIS 3110",
            },
          },
        ],
      ],
    });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("sent");
    expect(student.whereCalls).toEqual([
      ["dueDate", ">=", "2026-10-19"],
      ["dueDate", "<=", "2026-10-21"],
      ["dueDate", ">=", "2026-10-19"],
      ["dueDate", "<=", "2026-10-21"],
    ]);
    const expectedFields = [
      "dueDate",
      "dueTime",
      "status",
      "needsReview",
      "assignmentName",
      "courseName",
    ];
    expect(student.selectCalls).toEqual([expectedFields, expectedFields]);
    expect(emailed()).toEqual([["a1", "a2"]]);
  });

  it("sends for a submitted assessment when the setting is missing, and skips when false", async () => {
    const submitted = [
      [
        {
          id: "a1",
          data: {
            dueDate: "2026-10-21",
            dueTime: "23:59",
            status: "Submitted",
            assignmentName: "Lab a1",
            courseName: "CIS 3760",
          },
        },
      ],
    ];

    const first = fakeRecords();
    const { auth } = makeAuth();
    const optedIn = fakeStudent("u1", { semesters: submitted });
    expect(await processUser(first.db, auth, createReminderMailer(), optedIn.doc, runTime(0))).toBe(
      "sent",
    );

    const second = fakeRecords();
    const optedOut = fakeStudent("u1", {
      userData: { notifySubmittedAssessments: false },
      semesters: submitted,
    });
    expect(
      await processUser(second.db, auth, createReminderMailer(), optedOut.doc, runTime(0)),
    ).toBe("skipped");
  });

  it("falls back to Toronto when the stored time zone is invalid", async () => {
    const { db } = fakeRecords();
    const { auth } = makeAuth();
    const student = fakeStudent("u1", { userData: { timeZone: "Not/A_Zone" } });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("sent");
    expect(student.updates).toEqual([nextMorning]);
  });

  it("records missing assessment or course names as empty strings", async () => {
    const { db, records } = fakeRecords();
    const { auth } = makeAuth();
    const student = fakeStudent("u1", {
      semesters: [
        [
          {
            id: "a1",
            data: {
              dueDate: "2026-10-21",
              dueTime: "23:59",
              status: "Not started",
            },
          },
        ],
      ],
    });

    await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(records.get(recordId("a1"))).toMatchObject({
      assessmentTitle: "",
      courseName: "",
    });
  });

  it("sends to a confirmed address with different case without calling Auth", async () => {
    const { db } = fakeRecords();
    const { auth, getUser } = makeAuth();
    const student = fakeStudent("u1", {
      userData: {
        email: "Student@Example.Test",
        verifiedEmail: "student@example.test",
      },
    });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("sent");
    expect(getUser).not.toHaveBeenCalled();
    expect(sendMail.mock.calls[0][0].to).toBe("Student@Example.Test");
  });

  it("sends to the account's own address after one Auth call", async () => {
    const { db } = fakeRecords();
    const { auth, getUser } = makeAuth(vi.fn(async () => ({ email: "student@example.test" })));
    const student = fakeStudent("u1", {
      userData: {
        email: "student@example.test",
        verifiedEmail: undefined,
      },
    });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("sent");
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe("student@example.test");
  });

  it("sends to the account email when the chosen address is unconfirmed", async () => {
    const { db } = fakeRecords();
    const { auth, getUser } = makeAuth(vi.fn(async () => ({ email: "account@example.test" })));
    const student = fakeStudent("u1", {
      userData: {
        email: "other@example.test",
        verifiedEmail: undefined,
      },
    });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("sent");
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe("account@example.test");
  });

  it.each([
    [
      "auth/user-not-found",
      vi.fn(async () => {
        throw Object.assign(new Error("User not found"), { code: "auth/user-not-found" });
      }),
    ],
    ["an account with no email", vi.fn(async () => ({ email: undefined }))],
  ])("skips, writes no record and moves on when Auth returns %s", async (_label, getUser) => {
    const { db, records } = fakeRecords();
    const { auth } = makeAuth(getUser);
    const student = fakeStudent("u1", {
      userData: {
        email: "other@example.test",
        verifiedEmail: undefined,
      },
    });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("skipped");
    expect(records.size).toBe(0);
    expect(sendMail).not.toHaveBeenCalled();
    expect(student.updates).toEqual([nextMorning]);
  });

  it("rejects and leaves nextReminderAt unchanged on other Auth errors", async () => {
    const { db } = fakeRecords();
    const { auth } = makeAuth(
      vi.fn(async () => {
        throw Object.assign(new Error("Auth unavailable"), { code: "auth/internal-error" });
      }),
    );
    const student = fakeStudent("u1", {
      userData: {
        email: "other@example.test",
        verifiedEmail: undefined,
      },
    });

    await expect(
      processUser(db, auth, createReminderMailer(), student.doc, runTime(0)),
    ).rejects.toThrow("Auth unavailable");
    expect(student.updates).toEqual([]);
  });

  it("makes no Auth call when nothing is due", async () => {
    const { db } = fakeRecords();
    const { auth, getUser } = makeAuth();
    const student = fakeStudent("u1", {
      userData: { verifiedEmail: undefined },
      semesters: [[]],
    });

    const status = await processUser(db, auth, createReminderMailer(), student.doc, runTime(0));
    expect(status).toBe("skipped");
    expect(getUser).not.toHaveBeenCalled();
    expect(student.updates).toEqual([nextMorning]);
  });
});
