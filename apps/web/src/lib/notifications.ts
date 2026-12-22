import { getAdmin } from "./firebase-admin";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore, type Firestore } from "firebase-admin/firestore";
import { createReminderMailer } from "./email";
import { STOP_AFTER_MS, USERS_AT_ONCE, cronRunId } from "./reminderCron";
import { processUser } from "./studentReminders";
import { mapWithConcurrency } from "../utils/async";
import { existingAddressToConfirm } from "../utils/notificationEmail";
import { devLog } from "../utils/devLog";

/** One run's result: returned by the cron route and saved as `lastRun` in `cronRuns/{UTC date}`. */
export interface CronRunSummary {
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  /** Users the day's sweep gave a first `nextReminderAt`; null when the sweep had already run. */
  scheduled: number | null;
  /** Users whose `nextReminderAt` had come. */
  users: number;
  /** Emails that went out: at most one per user, whatever number of assessments it lists. */
  sent: number;
  failed: number;
  /** Emails left for the next run because the email login failed; no try was counted. */
  held: number;
  userErrors: number;
  /** Whether the run ran out of time (`STOP_AFTER_MS`) with users still to go. */
  stoppedEarly: boolean;
  /** How many of `users` it didn't reach; the next run picks them up. */
  usersLeft: number;
  /** The message of the error that stopped the run, or null when none did. */
  error: string | null;
}

/**
 * One reminder run as of `now` (the route passes a simulated moment in development only). Only
 * users whose `nextReminderAt` has come are read, so calling it twice in a row sends nothing new.
 */
export async function checkAndSendNotifications(now: Date = new Date()): Promise<CronRunSummary> {
  const clockStart = Date.now();
  let db: Firestore | undefined;
  let scheduled: number | null = null;
  let users = 0;
  let sent = 0;
  let failed = 0;
  let held = 0;
  let userErrors = 0;
  let usersLeft = 0;

  const summarize = (runError: unknown): CronRunSummary => {
    const durationMs = Date.now() - clockStart;
    return {
      startedAt: now,
      finishedAt: new Date(now.getTime() + durationMs),
      durationMs,
      scheduled,
      users,
      sent,
      failed,
      held,
      userErrors,
      stoppedEarly: usersLeft > 0,
      usersLeft,
      error:
        runError === undefined
          ? null
          : runError instanceof Error
            ? runError.message
            : String(runError),
    };
  };

  const mailer = createReminderMailer();
  try {
    const app = await getAdmin();
    const firestore = getFirestore(app);
    db = firestore; // for the catch below
    const auth = getAuth(app);
    try {
      await confirmExistingAddresses(firestore, now);
    } catch (migrationError) {
      // The claim was released, so the next run tries again; reminders still go out meanwhile.
      console.error("Reminder cron: could not confirm existing addresses", migrationError);
    }
    try {
      scheduled = await scheduleUnscheduledUsers(firestore, now);
    } catch (sweepError) {
      // Users who already have a nextReminderAt still get their reminders; the next run retries.
      console.error("Reminder cron: could not schedule new users", sweepError);
    }

    const dueUsers = await firestore.collection("users").where("nextReminderAt", "<=", now).get();
    devLog(`Reminder cron: ${dueUsers.size} users due at ${now.toISOString()}`);

    // A few users at a time
    await mapWithConcurrency(dueUsers.docs, USERS_AT_ONCE, async (userDoc) => {
      users++;
      // Measured on the real clock, because `now` can be a simulated moment
      if (Date.now() - clockStart >= STOP_AFTER_MS) {
        usersLeft++;
        return;
      }
      try {
        const status = await processUser(firestore, auth, mailer, userDoc, now);
        if (status === "sent") sent++;
        if (status === "failed") failed++;
        if (status === "held") held++;
      } catch (userError) {
        // nextReminderAt wasn't advanced, so the next run tries this user again.
        console.error("Reminder cron: could not process a user", {
          uid: userDoc.id,
          error: userError,
        });
        userErrors++;
      }
    });

    const summary = summarize(undefined);
    devLog("Reminder cron: run finished", summary);
    await recordRun(firestore, summary);
    return summary;
  } catch (error) {
    // The route logs the error itself; record that the run stopped, if Firestore is reachable.
    if (db) await recordRun(db, summarize(error));
    throw error;
  } finally {
    mailer.close();
  }
}

// gRPC status ALREADY_EXISTS, which DocumentReference.create() throws when the doc is there.
const ALREADY_EXISTS = 6;

/**
 * Once ever: marks the address every user saved before confirm links existed as confirmed
 * (`verifiedEmail`), so the links move no one's reminders; only an address saved since needs
 * its link. The marker `migrations/d11-existing-addresses` (server-only) claims it, so
 * overlapping runs do it once; a failure releases the claim for the next run, and users already
 * confirmed are skipped.
 */
async function confirmExistingAddresses(db: Firestore, now: Date): Promise<void> {
  const marker = db.collection("migrations").doc("d11-existing-addresses");
  try {
    await marker.create({ startedAt: now });
  } catch (error) {
    if ((error as { code?: unknown }).code === ALREADY_EXISTS) return;
    throw error;
  }

  try {
    const users = await db.collection("users").select("email", "verifiedEmail").get();
    const toConfirm = users.docs.flatMap((doc) => {
      const address = existingAddressToConfirm(doc.get("email"), doc.get("verifiedEmail"));
      return address ? [{ ref: doc.ref, address }] : [];
    });
    for (let start = 0; start < toConfirm.length; start += 500) {
      const batch = db.batch();
      for (const { ref, address } of toConfirm.slice(start, start + 500)) {
        batch.update(ref, { verifiedEmail: address });
      }
      await batch.commit();
    }
    await marker.update({ finishedAt: new Date(), users: users.size, confirmed: toConfirm.length });
    devLog(`Reminder cron: confirmed ${toConfirm.length} existing addresses (D11)`);
  } catch (error) {
    await marker.delete().catch((deleteError: unknown) => {
      console.error("Reminder cron: could not release the D11 claim", deleteError);
    });
    throw error;
  }
}

/** The earliest Firestore timestamp: a range from it matches every Timestamp and nothing else. */
const EARLIEST_TIMESTAMP = new Timestamp(-62_135_596_800, 0);

/**
 * Once per UTC day, sets `nextReminderAt` to now for every user without one, so this run reads
 * them: users from before the field existed, then anyone whose sign-in didn't set it. A user is
 * only ever read through the `nextReminderAt` query, and Firestore can't query a missing field,
 * so two counts (one read per 1,000 users each) say first whether any user lacks a timestamp
 * there, and only then is every user doc read.
 */
async function scheduleUnscheduledUsers(db: Firestore, now: Date): Promise<number | null> {
  const runRef = db.collection("cronRuns").doc(cronRunId(now));
  if ((await runRef.get()).get("sweptAt")) return null;

  const users = db.collection("users");
  // One read-only transaction, so both counts see the same users
  const [all, scheduled] = await db.runTransaction(
    (transaction) =>
      Promise.all([
        transaction.get(users.count()),
        transaction.get(users.where("nextReminderAt", ">=", EARLIEST_TIMESTAMP).count()),
      ]),
    { readOnly: true },
  );
  let unscheduledCount = 0;
  if (all.data().count > scheduled.data().count) {
    const allUsers = await users.select("nextReminderAt").get();
    const unscheduled = allUsers.docs.filter(
      (doc) => !(doc.get("nextReminderAt") instanceof Timestamp),
    );
    for (let start = 0; start < unscheduled.length; start += 500) {
      const batch = db.batch();
      for (const doc of unscheduled.slice(start, start + 500)) {
        batch.update(doc.ref, { nextReminderAt: now });
      }
      await batch.commit();
    }
    unscheduledCount = unscheduled.length;
  }

  await runRef.set({ sweptAt: now }, { merge: true });
  return unscheduledCount;
}

/**
 * Keeps the day's totals and the latest run in `cronRuns/{UTC date}`, readable long after
 * Vercel's 1-hour log window. No client rule matches `cronRuns`, so it is server-only.
 */
async function recordRun(db: Firestore, summary: CronRunSummary) {
  try {
    await db
      .collection("cronRuns")
      .doc(cronRunId(summary.startedAt))
      .set(
        {
          runs: FieldValue.increment(1),
          sent: FieldValue.increment(summary.sent),
          failed: FieldValue.increment(summary.failed),
          // Every key is written each time, so the merge replaces the previous run's values.
          lastRun: summary,
        },
        { merge: true },
      );
  } catch (error) {
    console.error("Reminder cron: could not save the run summary", error);
  }
}
