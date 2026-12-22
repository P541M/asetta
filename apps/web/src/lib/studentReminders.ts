import type { Auth } from "firebase-admin/auth";
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";
import type { ReminderMailer } from "./email";
import { MAX_SEND_ATTEMPTS, claimDecision } from "./reminderCron";
import { reminderPreferences } from "./reminderPreferences";
import {
  dueReminders,
  nextReminderRun,
  reminderDueDates,
  reminderRecordId,
  resolveTimeZone,
  type DueReminder,
  type ReminderAssessment,
} from "./reminderSchedule";
import {
  cleanEmail,
  notificationEmailStatus,
  reminderRecipient,
  sameAddress,
} from "../utils/notificationEmail";
import { devLog } from "../utils/devLog";

/** What became of one user's reminder email; "skipped" when there was nothing to send. */
type EmailStatus = "sent" | "failed" | "held" | "skipped";

/** Sends one user's due reminders in one email, then moves their `nextReminderAt` on. */
export async function processUser(
  db: Firestore,
  auth: Auth,
  mailer: ReminderMailer,
  userDoc: QueryDocumentSnapshot,
  now: Date,
): Promise<EmailStatus> {
  const userData = userDoc.data();
  const timeZone = resolveTimeZone(userData.timeZone);
  let outcome: { status: EmailStatus; retry: boolean } = { status: "skipped", retry: false };

  const preferences = reminderPreferences(userData);
  if (preferences) {
    const { assessments, names } = await readAssessments(
      userDoc,
      reminderDueDates(timeZone, now, preferences.daysBefore),
    );
    outcome = await sendReminders(db, mailer, {
      uid: userDoc.id,
      getRecipient: () =>
        reminderAddress(auth, userDoc.id, preferences.email, userData.verifiedEmail),
      reminders: dueReminders({
        assessments,
        settings: preferences,
        timeZone,
        now,
      }),
      names,
      now,
    });
  } else {
    devLog(`Reminder cron: ${userDoc.id} gets no reminders`);
  }

  // A user with reminders off is still moved on, so they aren't read again until tomorrow.
  await userDoc.ref.update({ nextReminderAt: nextReminderRun(timeZone, now, outcome.retry) });
  return outcome.status;
}

/**
 * Where this user's reminders go: the chosen address once it is the account's own or
 * confirmed through the link, else the account's sign-in email. Null: nowhere to send.
 */
async function reminderAddress(
  auth: Auth,
  uid: string,
  email: string,
  verifiedEmail: unknown,
): Promise<string | null> {
  // A confirmed address needs no account email, so no Auth call stands between it and a send
  if (sameAddress(email, verifiedEmail)) {
    devLog(`Reminder cron: ${uid} chose the confirmed address`);
    return cleanEmail(email);
  }
  let accountEmail: string | null = null;
  try {
    accountEmail = (await auth.getUser(uid)).email ?? null;
  } catch (error) {
    // A user doc whose account is gone has no account email; anything else is retried next run
    if ((error as { code?: unknown }).code !== "auth/user-not-found") throw error;
  }
  const addresses = { email, verifiedEmail, accountEmail };
  const status = notificationEmailStatus(addresses);
  devLog(
    `Reminder cron: ${uid} chose ${status === "unconfirmed" ? "an unconfirmed" : `the ${status}`} address`,
  );
  return reminderRecipient(addresses);
}

interface AssessmentNames {
  assessmentTitle: string;
  courseName: string;
}

/**
 * The user's assessments due in `dueDates`, the range a reminder can come from now
 * (`reminderDueDates`), read from every semester at once with only the fields a reminder uses.
 * A stored date that isn't YYYY-MM-DD falls outside the range, and `dueReminders` would skip it
 * anyway.
 */
async function readAssessments(
  userDoc: QueryDocumentSnapshot,
  dueDates: { from: string; to: string },
) {
  const assessments: ReminderAssessment[] = [];
  const names = new Map<string, AssessmentNames>();
  const semesters = await userDoc.ref.collection("semesters").select().get();
  const snapshots = await Promise.all(
    semesters.docs.map((semester) =>
      semester.ref
        .collection("assessments")
        .where("dueDate", ">=", dueDates.from)
        .where("dueDate", "<=", dueDates.to)
        .select("dueDate", "dueTime", "status", "needsReview", "assignmentName", "courseName")
        .get(),
    ),
  );
  for (const snapshot of snapshots) {
    for (const doc of snapshot.docs) {
      const data = doc.data();
      assessments.push({
        id: doc.id,
        dueDate: data.dueDate,
        dueTime: data.dueTime,
        status: data.status,
        needsReview: data.needsReview,
      });
      names.set(doc.id, {
        assessmentTitle: String(data.assignmentName ?? ""),
        courseName: String(data.courseName ?? ""),
      });
    }
  }
  return { assessments, names };
}

const toDate = (value: unknown): Date | null =>
  value instanceof Timestamp ? value.toDate() : value instanceof Date ? value : null;

interface ReminderWithRecord {
  reminder: DueReminder;
  ref: DocumentReference;
}

/**
 * Which of these reminders this run may send now, by their records. `retry`: another one still
 * waits for its next try, or another run is busy with it.
 */
async function readClaims(
  source: { getAll(...refs: DocumentReference[]): Promise<DocumentSnapshot[]> },
  reminders: ReminderWithRecord[],
  now: Date,
) {
  const claims: (ReminderWithRecord & { attempt: number })[] = [];
  let retry = false;
  const snapshots = await source.getAll(...reminders.map(({ ref }) => ref));
  snapshots.forEach((snapshot, index) => {
    const decision = claimDecision(
      snapshot.exists
        ? {
            status: snapshot.get("status"),
            attempts: snapshot.get("attempts"),
            lastAttemptAt: toDate(snapshot.get("lastAttemptAt")),
          }
        : undefined,
      now,
    );
    if (decision.claim) claims.push({ ...reminders[index], attempt: decision.attempt });
    else if (decision.reason === "waiting" || decision.reason === "sending") retry = true;
  });
  return { claims, retry };
}

/**
 * Claims, sends and records one user's reminders: one email lists every one that hasn't gone
 * out, and each keeps its own record, so what was sent is never repeated. `retry` says whether
 * this user needs another look before tomorrow: a failed send with attempts left, a reminder
 * another run is busy with, or reminders held because the email login failed.
 */
export async function sendReminders(
  db: Firestore,
  mailer: ReminderMailer,
  {
    uid,
    getRecipient,
    reminders,
    names,
    now,
  }: {
    uid: string;
    /** Asked only when there is something to send. */
    getRecipient: () => Promise<string | null>;
    reminders: DueReminder[];
    /** By assessment ID. */
    names: Map<string, AssessmentNames>;
    now: Date;
  },
): Promise<{ status: EmailStatus; retry: boolean }> {
  if (reminders.length === 0) return { status: "skipped", retry: false };

  // A sent reminder stays due for the catch-up days; settle those with one read, no transaction.
  const notifications = db.collection("notifications");
  const unsent = await readClaims(
    db,
    reminders.map((reminder) => ({
      reminder,
      ref: notifications.doc(reminderRecordId(uid, reminder)),
    })),
    now,
  );
  if (unsent.claims.length === 0) return { status: "skipped", retry: unsent.retry };

  const recipient = await getRecipient();
  if (!recipient) {
    devLog(`Reminder cron: ${uid} has no address to send to, skipping`);
    return { status: "skipped", retry: false };
  }

  // Before the claim, which counts a try
  if (!(await mailer.canSend())) return { status: "held", retry: true };

  // Claim the reminders before sending: the transaction lets only one run move a record to
  // "sending", so overlapping runs (the schedule and a backstop) can't both send it.
  const claimed = await db.runTransaction(async (transaction) => {
    const current = await readClaims(transaction, unsent.claims, now);
    for (const { reminder, ref, attempt } of current.claims) {
      transaction.set(
        ref,
        {
          userId: uid,
          assessmentId: reminder.assessmentId,
          ...names.get(reminder.assessmentId)!,
          targetDay: reminder.targetDay,
          daysUntilDue: reminder.daysUntilDue,
          status: "sending",
          attempts: attempt,
          lastAttemptAt: now,
        },
        { merge: true },
      );
    }
    return current;
  });
  const { claims } = claimed;
  const retry = unsent.retry || claimed.retry;
  if (claims.length === 0) return { status: "skipped", retry };

  // In one batch, so the reminders of one email never end up with different outcomes
  const record = async (outcome: DocumentData) => {
    const batch = db.batch();
    for (const { ref } of claims) batch.update(ref, outcome);
    await batch.commit();
  };

  try {
    await mailer.send(
      recipient,
      claims.map(({ reminder }) => ({
        ...names.get(reminder.assessmentId)!,
        dueDate: reminder.dueDate,
        dueTime: reminder.dueTime,
        daysUntilDue: reminder.daysUntilDue,
      })),
    );
  } catch (emailError) {
    // Log the codes only: nodemailer's messages can contain the recipient address.
    // The full message goes into the records (a server-only collection).
    const { code, responseCode } = (emailError ?? {}) as { code?: string; responseCode?: number };
    console.error("Reminder cron: send failed", {
      uid,
      reminders: claims.map(({ reminder, attempt }) => ({
        assessmentId: reminder.assessmentId,
        attempt,
      })),
      code,
      responseCode,
    });
    await record({
      status: "failed",
      error: emailError instanceof Error ? emailError.message : String(emailError),
    });
    return {
      status: "failed",
      retry: retry || claims.some(({ attempt }) => attempt < MAX_SEND_ATTEMPTS),
    };
  }

  try {
    await record({ status: "sent", sentAt: now, error: FieldValue.delete() });
  } catch (recordError) {
    // The email went out; the claims stay "sending", and are only retried once their lease is up.
    console.error("Reminder cron: sent, but could not record it", {
      uid,
      assessmentIds: claims.map(({ reminder }) => reminder.assessmentId),
      error: recordError,
    });
  }
  return { status: "sent", retry };
}
