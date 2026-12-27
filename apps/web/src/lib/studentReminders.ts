import type { Auth } from "firebase-admin/auth";
import {
  FieldValue,
  Timestamp,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase-admin/firestore";
import type { ReminderMailer } from "./email";
import { MAX_SEND_ATTEMPTS, claimFromRecords, type ReminderRecord } from "./reminderCron";
import { reminderPreferences } from "./reminderPreferences";
import {
  dueReminders,
  nextReminderRun,
  recordCoversDueDate,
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
import { schoolTimeZoneFromUserDoc } from "../utils/userDoc";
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
  const schoolTimeZone = schoolTimeZoneFromUserDoc(userData);
  let outcome: { status: EmailStatus; retry: boolean } = { status: "skipped", retry: false };

  const preferences = reminderPreferences(userData);
  if (preferences) {
    const { assessments, names } = await readAssessments(
      userDoc,
      reminderDueDates(timeZone, now, preferences.daysBefore, schoolTimeZone),
    );
    outcome = await sendReminders(db, mailer, {
      uid: userDoc.id,
      getRecipient: () =>
        reminderAddress(auth, userDoc.id, preferences.email, userData.verifiedEmail),
      reminders: dueReminders({
        assessments,
        settings: preferences,
        timeZone,
        schoolTimeZone,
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

const IN_QUERY_LIMIT = 30;

interface StoredReminderRecord extends ReminderRecord {
  id: string;
  ref: DocumentReference;
  assessmentId: unknown;
  dueDate: unknown;
  targetDay: unknown;
  daysUntilDue: unknown;
}

const toStoredRecord = (snapshot: DocumentSnapshot): StoredReminderRecord => ({
  id: snapshot.id,
  ref: snapshot.ref,
  assessmentId: snapshot.get("assessmentId"),
  status: snapshot.get("status"),
  attempts: snapshot.get("attempts"),
  lastAttemptAt: toDate(snapshot.get("lastAttemptAt")),
  dueDate: snapshot.get("dueDate"),
  targetDay: snapshot.get("targetDay"),
  daysUntilDue: snapshot.get("daysUntilDue"),
});

/**
 * Reads every stored notification record for these assessments belonging to `uid`, in parallel
 * batches of 30 (`in` query limit). Filters `userId` in memory to stay on the single-field index.
 */
async function readRecords(
  get: (query: Query) => Promise<QuerySnapshot>,
  notifications: CollectionReference,
  uid: string,
  assessmentIds: string[],
): Promise<StoredReminderRecord[]> {
  const uniqueIds = [...new Set(assessmentIds)];
  const queries: Promise<QuerySnapshot>[] = [];
  for (let start = 0; start < uniqueIds.length; start += IN_QUERY_LIMIT) {
    const batch = uniqueIds.slice(start, start + IN_QUERY_LIMIT);
    queries.push(
      get(
        notifications
          .where("assessmentId", "in", batch)
          .select(
            "userId",
            "assessmentId",
            "status",
            "attempts",
            "lastAttemptAt",
            "dueDate",
            "targetDay",
            "daysUntilDue",
          ),
      ),
    );
  }
  const snapshots = await Promise.all(queries);
  const records: StoredReminderRecord[] = [];
  for (const snapshot of snapshots) {
    for (const doc of snapshot.docs) {
      if (doc.get("userId") !== uid) continue;
      records.push(toStoredRecord(doc));
    }
  }
  return records;
}

/**
 * Which of these reminders this run may send now, by their records. `retry`: another one still
 * waits for its next try, or another run is busy with it.
 */
function decideClaims(
  notifications: CollectionReference,
  uid: string,
  records: StoredReminderRecord[],
  reminders: DueReminder[],
  now: Date,
) {
  const byAssessment = new Map<string, StoredReminderRecord[]>();
  for (const record of records) {
    if (typeof record.assessmentId !== "string") continue;
    const list = byAssessment.get(record.assessmentId);
    if (list) list.push(record);
    else byAssessment.set(record.assessmentId, [record]);
  }

  const claims: (ReminderWithRecord & { attempt: number })[] = [];
  let retry = false;
  for (const reminder of reminders) {
    const assessmentRecords = byAssessment.get(reminder.assessmentId) ?? [];
    const covering = assessmentRecords.filter((record) =>
      recordCoversDueDate(record, reminder.dueDate),
    );
    const { decision, record } = claimFromRecords(covering, now);
    if (decision.claim) {
      const taken = new Set(assessmentRecords.map((existing) => existing.id));
      const ref = record?.ref ?? notifications.doc(reminderRecordId(uid, reminder, taken));
      claims.push({ reminder, ref, attempt: decision.attempt });
    } else if (decision.reason === "waiting" || decision.reason === "sending") {
      retry = true;
    }
  }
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

  // A sent reminder stays in the window until it is due; settle those before opening a transaction.
  const notifications = db.collection("notifications");
  const existing = await readRecords(
    (query) => query.get(),
    notifications,
    uid,
    reminders.map((reminder) => reminder.assessmentId),
  );
  const unsent = decideClaims(notifications, uid, existing, reminders, now);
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
    const pending = unsent.claims.map(({ reminder }) => reminder);
    const [queried, direct] = await Promise.all([
      readRecords(
        (query) => transaction.get(query),
        notifications,
        uid,
        pending.map((reminder) => reminder.assessmentId),
      ),
      transaction.getAll(
        ...pending.map((reminder) => notifications.doc(reminderRecordId(uid, reminder))),
      ),
    ]);
    const byId = new Map(queried.map((record) => [record.id, record]));
    for (const snapshot of direct) {
      if (snapshot.exists && !byId.has(snapshot.id)) {
        byId.set(snapshot.id, toStoredRecord(snapshot));
      }
    }
    const current = decideClaims(notifications, uid, [...byId.values()], pending, now);
    for (const { reminder, ref, attempt } of current.claims) {
      transaction.set(
        ref,
        {
          userId: uid,
          assessmentId: reminder.assessmentId,
          ...names.get(reminder.assessmentId)!,
          dueDate: reminder.dueDate,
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
        ...reminder.local,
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
