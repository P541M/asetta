// The emulator suite for `firestore.rules` at the repo root: every write the app makes is
// allowed, and writes outside the schema are denied. `npm run test:rules` starts the Firestore
// emulator and runs it; `npm test` leaves it out. Each payload below copies the app's own write
// (the comment names where it lives), so change both together.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanDateWording } from "../lib/upload/normalize";
import { makeAssessment } from "@/test/assessments";
import type { Assessment } from "@/types/assessment";
import { checkEdit, editChanges, editValues, type EditValues } from "../utils/assessmentEdit";
import { mergeCoursePreferences } from "../utils/coursePreferences";
import { planCourseRename } from "../utils/courseRename";
import { restorableAssessment } from "../utils/restoreAssessment";
import { assessmentFromDoc } from "../utils/semesterAssessments";
import { sampleDocs } from "../../scripts/sample-student.mjs";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  getFirestore,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import {
  deleteApp as deleteAdminApp,
  initializeApp as initializeAdminApp,
} from "firebase-admin/app";
import { getFirestore as getAdminFirestore, Timestamp } from "firebase-admin/firestore";

const RULES_PATH = fileURLToPath(new URL("../../../../firestore.rules", import.meta.url));
const projectId = process.env.GCLOUD_PROJECT || "demo-asetta-rules";
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
if (!emulatorHost) {
  throw new Error("FIRESTORE_EMULATOR_HOST is not set: run `npm run test:rules`");
}
const portAt = emulatorHost.lastIndexOf(":");
const emulatorHostname = emulatorHost.slice(0, portAt);
const emulatorPort = Number(emulatorHost.slice(portAt + 1));

// The admin SDK bypasses the rules on the emulator, so it seeds what a test starts from
const adminApp = initializeAdminApp({ projectId }, "rules-admin");
const admin = getAdminFirestore(adminApp);
const clientApps: FirebaseApp[] = [];

setLogLevel("silent");

beforeAll(async () => {
  const response = await fetch(
    `http://${emulatorHost}/emulator/v1/projects/${projectId}:securityRules`,
    {
      method: "PUT",
      body: JSON.stringify({
        rules: { files: [{ name: "firestore.rules", content: readFileSync(RULES_PATH, "utf8") }] },
      }),
    },
  );
  if (!response.ok) throw new Error(`Could not load the rules: ${await response.text()}`);
});

afterAll(async () => {
  await Promise.all(clientApps.map((app) => deleteApp(app)));
  await deleteAdminApp(adminApp);
});

/** A client signed in as `uid` (null: signed out), as the app's client SDK sees Firestore. */
function clientAs(uid: string | null): Firestore {
  const app = initializeApp({ projectId, apiKey: "rules-test" }, `client-${clientApps.length}`);
  clientApps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(
    db,
    emulatorHostname,
    emulatorPort,
    uid ? { mockUserToken: { sub: uid } } : undefined,
  );
  return db;
}

/** A fresh user per test, so tests share no data. */
function newUser() {
  const uid = `user-${randomUUID()}`;
  return { uid, db: clientAs(uid) };
}

async function expectDenied(request: Promise<unknown>) {
  await expect(request).rejects.toMatchObject({ code: "permission-denied" });
}

const longText = (length: number) => "x".repeat(length);

/** A user doc as the app creates it, plus a key from an older version of the app. */
async function seedUser(uid: string, extra: Record<string, unknown> = {}) {
  const now = Timestamp.now();
  await admin.doc(`users/${uid}`).set({
    displayName: "Sam Lee",
    email: "sam@example.test",
    institution: "",
    createdAt: now,
    lastLogin: now,
    timeZone: "America/Toronto",
    nextReminderAt: now,
    photoURL: "https://example.test/legacy.png",
    ...extra,
  });
}

/** A semester doc, plus the dates an older version of the app could store. */
async function seedSemester(uid: string, semesterId = "fall") {
  await admin.doc(`users/${uid}/semesters/${semesterId}`).set({
    name: "Fall 2026",
    order: 0,
    startDate: "2026-09-08",
    endDate: "2026-12-18",
    createdAt: Timestamp.now(),
  });
  return semesterId;
}

/** An assessment as the upload route stores it, with a key an older edit row wrote. */
async function seedAssessment(
  uid: string,
  semesterId: string,
  extra: Record<string, unknown> = {},
) {
  const ref = admin.collection(`users/${uid}/semesters/${semesterId}/assessments`).doc();
  await ref.set({
    courseName: "CIS 3760",
    assignmentName: "Assignment 1",
    dueDate: "2026-10-30",
    dueTime: "23:59",
    weight: 20,
    status: "Not started",
    needsReview: true,
    createdAt: Timestamp.now(),
    ...extra,
  });
  return ref.id;
}

/** What saving the edit form writes (useAssessmentWrites `saveEdit`). */
function editWrite(opened: Assessment, edits: Partial<EditValues>) {
  const checked = checkEdit({ ...editValues(opened), ...edits }, opened, []);
  const changes = "fields" in checked ? editChanges(checked.fields, opened) : null;
  if (!changes) throw new Error("This edit writes nothing");
  return {
    ...changes.set,
    ...Object.fromEntries(changes.remove.map((key) => [key, deleteField()])),
    updatedAt: new Date(),
  };
}

describe("users/{uid}", () => {
  const userRef = (db: Firestore, uid: string) => doc(db, "users", uid);

  it("allows the sign-in create (userDocListener bootstrapUserDoc)", async () => {
    const { uid, db } = newUser();
    const now = new Date();
    await setDoc(userRef(db, uid), {
      displayName: "Sam Lee",
      email: "sam@example.test",
      institution: "",
      createdAt: now,
      lastLogin: now,
      timeZone: "America/Toronto",
      nextReminderAt: serverTimestamp(),
    });
  });

  it("allows the sign-in create without a zone", async () => {
    const { uid, db } = newUser();
    const now = new Date();
    await setDoc(userRef(db, uid), {
      displayName: "User",
      email: "",
      institution: "",
      createdAt: now,
      lastLogin: now,
      nextReminderAt: serverTimestamp(),
    });
  });

  it("allows the sign-in merges: lastLogin, and the zone with nextReminderAt", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await setDoc(userRef(db, uid), { lastLogin: new Date() }, { merge: true });
    await setDoc(
      userRef(db, uid),
      { lastLogin: new Date(), timeZone: "Asia/Kolkata", nextReminderAt: serverTimestamp() },
      { merge: true },
    );
  });

  it("allows reading your own doc", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    expect((await getDoc(userRef(db, uid))).exists()).toBe(true);
  });

  it("allows the Settings profile save (userDocWrites saveProfile)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await updateDoc(userRef(db, uid), {
      displayName: "Sam L.",
      institution: "University of Guelph",
      updatedAt: new Date(),
    });
  });

  it("allows each Settings display preference (userDocWrites saveDisplayPreference)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    for (const field of ["showDaysTillDue", "showWeight", "showNotes", "showStatsBar"]) {
      await updateDoc(userRef(db, uid), { [field]: false, updatedAt: new Date() });
    }
  });

  it("allows the Settings notifications save (userDocWrites saveNotificationSettings)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await updateDoc(userRef(db, uid), {
      emailNotifications: true,
      notificationDaysBefore: 3,
      email: "sam.lee@uni.example.test",
      notifySubmittedAssessments: false,
      hasConsentedToNotifications: true,
      nextReminderAt: serverTimestamp(),
      updatedAt: new Date(),
    });
  });

  it("allows finishing onboarding (userDocWrites finishOnboarding)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await updateDoc(userRef(db, uid), {
      hasCompletedOnboarding: true,
      onboardingCompletedAt: new Date(),
      hasConsentedToNotifications: true,
      emailNotifications: true,
      notificationDaysBefore: 7,
      email: "sam@example.test",
      nextReminderAt: serverTimestamp(),
    });
  });

  it("allows skipping onboarding (userDocWrites skipOnboarding)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    const skipped = {
      hasCompletedOnboarding: true,
      onboardingCompletedAt: new Date(),
      onboardingSkipped: true,
    };
    await runTransaction(
      db,
      async (transaction) => {
        transaction.update(userRef(db, uid), skipped);
      },
      { maxAttempts: 1 },
    );
    await updateDoc(userRef(db, uid), skipped);
  });

  it("allows removing a field, which reads back as its default", async () => {
    const { uid, db } = newUser();
    await seedUser(uid, { verifiedEmail: "sam.lee@uni.example.test" });
    await updateDoc(userRef(db, uid), { verifiedEmail: deleteField(), photoURL: deleteField() });
  });

  it("denies a confirmed address written by the client (only the server sets it)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await expectDenied(updateDoc(userRef(db, uid), { verifiedEmail: "someone@example.test" }));
    await expectDenied(
      setDoc(userRef(db, uid), { verifiedEmail: "someone@example.test" }, { merge: true }),
    );
  });

  it("denies a confirmed address in the create", async () => {
    const { uid, db } = newUser();
    await expectDenied(
      setDoc(userRef(db, uid), { email: "a@example.test", verifiedEmail: "a@example.test" }),
    );
  });

  it("denies nextReminderAt as anything but the server's time", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await expectDenied(updateDoc(userRef(db, uid), { nextReminderAt: new Date() }));
    await expectDenied(updateDoc(userRef(db, uid), { nextReminderAt: new Date(2000, 0, 1) }));
  });

  it("denies a key the app never writes", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await expectDenied(updateDoc(userRef(db, uid), { isAdmin: true }));
  });

  it("denies wrong types", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await expectDenied(updateDoc(userRef(db, uid), { displayName: 42 }));
    await expectDenied(updateDoc(userRef(db, uid), { emailNotifications: "yes" }));
    await expectDenied(updateDoc(userRef(db, uid), { notificationDaysBefore: "3" }));
    await expectDenied(updateDoc(userRef(db, uid), { notificationDaysBefore: 2.5 }));
    await expectDenied(updateDoc(userRef(db, uid), { lastLogin: "2026-10-16" }));
    await expectDenied(updateDoc(userRef(db, uid), { timeZone: null }));
  });

  it("denies strings over their cap", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await expectDenied(
      updateDoc(userRef(db, uid), { email: `${longText(243)}@example.test` }), // 256 characters
    );
    await expectDenied(updateDoc(userRef(db, uid), { displayName: longText(201) }));
    await expectDenied(updateDoc(userRef(db, uid), { institution: longText(201) }));
    await expectDenied(updateDoc(userRef(db, uid), { timeZone: longText(65) }));
  });

  it("allows the sign-in merge that keeps the zone the device left (userDocListener)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await setDoc(
      userRef(db, uid),
      {
        lastLogin: new Date(),
        timeZone: "America/Vancouver",
        nextReminderAt: serverTimestamp(),
        previousTimeZone: "America/Toronto",
      },
      { merge: true },
    );
  });

  it("allows setting and removing the school's zone (userDocWrites saveSchoolTimeZone)", async () => {
    const { uid, db } = newUser();
    await seedUser(uid, { previousTimeZone: "America/Toronto" });
    for (const zone of ["America/Toronto", deleteField()]) {
      await updateDoc(userRef(db, uid), {
        schoolTimeZone: zone,
        previousTimeZone: deleteField(),
        nextReminderAt: serverTimestamp(),
        updatedAt: new Date(),
      });
    }
  });

  it.each(["schoolTimeZone", "previousTimeZone"])(
    "denies a %s that isn't a short string",
    async (field) => {
      const { uid, db } = newUser();
      await seedUser(uid);
      await expectDenied(updateDoc(userRef(db, uid), { [field]: 42 }));
      await expectDenied(updateDoc(userRef(db, uid), { [field]: null }));
      await expectDenied(updateDoc(userRef(db, uid), { [field]: longText(65) }));
      const other = clientAs(`user-${randomUUID()}`);
      await expectDenied(updateDoc(userRef(other, uid), { [field]: "America/Toronto" }));
    },
  );

  it("denies deleting the user doc", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    await expectDenied(deleteDoc(userRef(db, uid)));
  });

  it("denies another user's doc, and a signed-out client", async () => {
    const { uid } = newUser();
    await seedUser(uid);
    const other = clientAs(`user-${randomUUID()}`);
    await expectDenied(getDoc(userRef(other, uid)));
    await expectDenied(updateDoc(userRef(other, uid), { displayName: "Not you" }));
    const signedOut = clientAs(null);
    await expectDenied(getDoc(userRef(signedOut, uid)));
    await expectDenied(setDoc(userRef(signedOut, uid), { displayName: "Nobody" }));
  });
});

describe("users/{uid}/semesters/{semesterId}", () => {
  const semesters = (db: Firestore, uid: string) => collection(db, "users", uid, "semesters");

  it("allows adding a semester with setDoc (semesterWrites createSemester)", async () => {
    const { uid, db } = newUser();
    await getDocs(semesters(db, uid));
    await setDoc(doc(semesters(db, uid)), { name: "Winter 2027", createdAt: new Date(), order: 1 });
  });

  it("allows the onboarding semester with setDoc (semesterWrites createSemester)", async () => {
    const { uid, db } = newUser();
    await getDocs(semesters(db, uid));
    await setDoc(doc(semesters(db, uid)), {
      name: "Fall 2026",
      createdAt: new Date(),
      order: 0,
    });
  });

  it("allows a rename and a reorder (semesterWrites renameSemester, saveSemesterOrder)", async () => {
    const { uid, db } = newUser();
    await seedSemester(uid, "fall");
    await seedSemester(uid, "winter");
    await updateDoc(doc(db, "users", uid, "semesters", "fall"), {
      name: "Fall term 2026",
      updatedAt: new Date(),
    });
    const batch = writeBatch(db);
    const updatedAt = new Date();
    batch.update(doc(db, "users", uid, "semesters", "winter"), { order: 0, updatedAt });
    batch.update(doc(db, "users", uid, "semesters", "fall"), { order: 1, updatedAt });
    await batch.commit();
  });

  it("allows deleting a semester with its assessments and course preferences (semesterWrites deleteSemester)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const assessmentId = await seedAssessment(uid, semesterId);
    await Promise.all([
      admin
        .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/CIS 3760`)
        .set({ color: "#2563EB" }),
      admin
        .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/%MATH%2FSTAT 2050`)
        .set({ targetGrade: 80 }),
    ]);
    const [assessments, preferences] = await Promise.all([
      getDocs(collection(db, "users", uid, "semesters", semesterId, "assessments")),
      getDocs(collection(db, "users", uid, "semesters", semesterId, "coursePreferences")),
    ]);
    expect(assessments.docs.map((snapshot) => snapshot.id)).toEqual([assessmentId]);
    expect(preferences.docs.map((snapshot) => snapshot.id).sort()).toEqual([
      "%MATH%2FSTAT 2050",
      "CIS 3760",
    ]);
    const batch = writeBatch(db);
    batch.delete(doc(db, "users", uid, "semesters", semesterId));
    assessments.docs.forEach((snapshot) => batch.delete(snapshot.ref));
    preferences.docs.forEach((snapshot) => batch.delete(snapshot.ref));
    await batch.commit();

    const [semesterSnap, assessmentSnap, plainPrefsSnap, escapedPrefsSnap] = await Promise.all([
      admin.doc(`users/${uid}/semesters/${semesterId}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${assessmentId}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/coursePreferences/CIS 3760`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/coursePreferences/%MATH%2FSTAT 2050`).get(),
    ]);
    expect(semesterSnap.exists).toBe(false);
    expect(assessmentSnap.exists).toBe(false);
    expect(plainPrefsSnap.exists).toBe(false);
    expect(escapedPrefsSnap.exists).toBe(false);
  });

  it("denies other keys, wrong types and long names", async () => {
    const { uid, db } = newUser();
    await seedSemester(uid, "fall");
    const ref = doc(db, "users", uid, "semesters", "fall");
    await expectDenied(updateDoc(ref, { archived: true }));
    await expectDenied(updateDoc(ref, { name: 2026 }));
    await expectDenied(updateDoc(ref, { order: "1" }));
    await expectDenied(updateDoc(ref, { name: longText(201) }));
    await expectDenied(addDoc(semesters(db, uid), { name: "Fall", order: 0, createdAt: "today" }));
  });

  it("denies another user's semesters", async () => {
    const { uid } = newUser();
    await seedSemester(uid, "fall");
    const other = clientAs(`user-${randomUUID()}`);
    await expectDenied(getDocs(semesters(other, uid)));
    await expectDenied(addDoc(semesters(other, uid), { name: "Mine now", order: 0 }));
    await expectDenied(deleteDoc(doc(other, "users", uid, "semesters", "fall")));
  });
});

describe("users/{uid}/semesters/{semesterId}/assessments/{assessmentId}", () => {
  const assessmentRef = (db: Firestore, uid: string, semesterId: string, id: string) =>
    doc(db, "users", uid, "semesters", semesterId, "assessments", id);

  it("allows the Add form with setDoc (AddAssessmentForm handleSubmit)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    await setDoc(doc(collection(db, "users", uid, "semesters", semesterId, "assessments")), {
      courseName: "CIS 3760",
      assignmentName: "Lab 1",
      dueDate: "2026-10-20",
      dueTime: "23:59",
      weight: 5,
      status: "Not started",
      createdAt: new Date(),
    });
  });

  it("allows adding a bonus assessment with setDoc and toggling isBonus on edit (useAssessmentWrites)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const createdRef = doc(collection(db, "users", uid, "semesters", semesterId, "assessments"));
    await setDoc(createdRef, {
      courseName: "CIS 3760",
      assignmentName: "Course survey (bonus)",
      dueDate: "2026-10-20",
      dueTime: "23:59",
      weight: 2,
      isBonus: true,
      status: "Not started",
      createdAt: new Date(),
    });
    const createdSnap = await admin
      .doc(`users/${uid}/semesters/${semesterId}/assessments/${createdRef.id}`)
      .get();
    expect(createdSnap.get("isBonus")).toBe(true);

    const regularId = await seedAssessment(uid, semesterId);
    await updateDoc(assessmentRef(db, uid, semesterId, regularId), {
      isBonus: true,
      bestOf: deleteField(),
      updatedAt: new Date(),
    });
    const turnedOn = await admin
      .doc(`users/${uid}/semesters/${semesterId}/assessments/${regularId}`)
      .get();
    expect(turnedOn.get("isBonus")).toBe(true);

    await updateDoc(assessmentRef(db, uid, semesterId, regularId), {
      isBonus: deleteField(),
      updatedAt: new Date(),
    });
    const turnedOff = await admin
      .doc(`users/${uid}/semesters/${semesterId}/assessments/${regularId}`)
      .get();
    expect(turnedOff.get("isBonus")).toBeUndefined();
  });

  it("allows reading the semester's assessments, as the live listener does", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    await seedAssessment(uid, semesterId);
    const undated = await seedAssessment(uid, semesterId);
    await updateDoc(assessmentRef(db, uid, semesterId, undated), { dueDate: deleteField() });
    const snapshot = await getDocs(
      collection(db, "users", uid, "semesters", semesterId, "assessments"),
    );
    expect(snapshot.size).toBe(2);
  });

  it("allows a status change, and one for several at once (useAssessmentWrites)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    for (const status of ["In progress", "Submitted", "Missed", "Not started"]) {
      await updateDoc(assessmentRef(db, uid, semesterId, id), {
        status,
        updatedAt: serverTimestamp(),
      });
    }
    const batch = writeBatch(db);
    for (const each of [id, await seedAssessment(uid, semesterId)]) {
      batch.update(assessmentRef(db, uid, semesterId, each), {
        status: "Submitted",
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  });

  it("changes none of the rows when one update in a status batch is refused", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const first = await seedAssessment(uid, semesterId, { status: "Not started" });
    const second = await seedAssessment(uid, semesterId, { status: "Not started" });
    const batch = writeBatch(db);
    batch.update(assessmentRef(db, uid, semesterId, first), {
      status: "Submitted",
      updatedAt: serverTimestamp(),
    });
    batch.update(assessmentRef(db, uid, semesterId, second), {
      status: "Done",
      updatedAt: serverTimestamp(),
    });
    await expectDenied(batch.commit());
    const [firstSnap, secondSnap] = await Promise.all([
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${first}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${second}`).get(),
    ]);
    expect(firstSnap.get("status")).toBe("Not started");
    expect(secondSnap.get("status")).toBe("Not started");
  });

  it("keeps a status and best-of group saved while the edit form was open (useAssessmentWrites)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId, { dateAsWritten: "TBA (exam period)" });
    const opened = makeAssessment({
      dueDate: "2026-10-30",
      weight: 20,
      needsReview: true,
      dateAsWritten: "TBA (exam period)",
    });
    await updateDoc(assessmentRef(db, uid, semesterId, id), {
      status: "Submitted",
      bestOf: { group: "quizzes", count: 2 },
      updatedAt: serverTimestamp(),
    });
    await updateDoc(
      assessmentRef(db, uid, semesterId, id),
      editWrite(opened, { assignmentName: "Assignment 1 (revised)" }),
    );
    const saved = await admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`).get();
    expect(saved.get("assignmentName")).toBe("Assignment 1 (revised)");
    expect(saved.get("status")).toBe("Submitted");
    expect(saved.get("bestOf")).toEqual({ group: "quizzes", count: 2 });
  });

  it("allows saving an edit with a date, clearing needsReview and dateAsWritten (useAssessmentWrites)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const opened = makeAssessment({
      dueDate: "2026-10-30",
      weight: 20,
      needsReview: true,
      dateAsWritten: "TBA (exam period)",
    });
    const id = await seedAssessment(uid, semesterId, { dateAsWritten: "TBA (exam period)" });
    await updateDoc(
      assessmentRef(db, uid, semesterId, id),
      editWrite(opened, {
        assignmentName: "Assignment 1 (revised)",
        dueDate: "2026-11-02",
        dueTime: "17:00",
        weight: "25",
        status: "In progress",
      }),
    );
    const saved = await admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`).get();
    expect(saved.get("dueDate")).toBe("2026-11-02");
    expect(saved.get("needsReview")).toBeUndefined();
    expect(saved.get("dateAsWritten")).toBeUndefined();

    const sameDayId = await seedAssessment(uid, semesterId, { dateAsWritten: "TBA (exam period)" });
    await updateDoc(
      assessmentRef(db, uid, semesterId, sameDayId),
      editWrite(opened, { dueDate: "2026-10-30" }),
    );
    const confirmed = await admin
      .doc(`users/${uid}/semesters/${semesterId}/assessments/${sameDayId}`)
      .get();
    expect(confirmed.get("dueDate")).toBe("2026-10-30");
    expect(confirmed.get("needsReview")).toBeUndefined();
    expect(confirmed.get("dateAsWritten")).toBeUndefined();
  });

  it("allows saving another field on a flagged assessment without clearing the flag or wording (useAssessmentWrites)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const opened = makeAssessment({
      dueDate: "2026-10-30",
      weight: 20,
      needsReview: true,
      dateAsWritten: "TBA (exam period)",
    });
    const id = await seedAssessment(uid, semesterId, { dateAsWritten: "TBA (exam period)" });
    await updateDoc(assessmentRef(db, uid, semesterId, id), editWrite(opened, { weight: "30" }));
    const saved = await admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`).get();
    expect(saved.get("weight")).toBe(30);
    expect(saved.get("dueDate")).toBe("2026-10-30");
    expect(saved.get("needsReview")).toBe(true);
    expect(saved.get("dateAsWritten")).toBe("TBA (exam period)");
  });

  it("allows the edit row on a doc that holds keys from older versions", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId, {
      status: "Completed",
      source: "gemini",
    });
    await admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`).update({ id });
    await updateDoc(assessmentRef(db, uid, semesterId, id), {
      courseName: "CIS 3760",
      assignmentName: "Assignment 1",
      dueDate: "2026-10-30",
      dueTime: "23:59",
      weight: 20,
      status: "Completed",
      needsReview: deleteField(),
      updatedAt: new Date(),
    });
  });

  it("allows saving and clearing notes (NoteEditor, through useNoteSave)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    const ref = assessmentRef(db, uid, semesterId, id);
    await updateDoc(ref, { notes: "<p>Bring a calculator</p>", updatedAt: new Date() });
    await updateDoc(ref, { updatedAt: new Date(), notes: null });
  });

  it("allows the grade calculator's saves (useAssessmentAutoSave)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    const ref = assessmentRef(db, uid, semesterId, id);
    await updateDoc(ref, { updatedAt: new Date(), mark: 85.5, status: "Submitted" });
    await updateDoc(ref, { updatedAt: new Date(), mark: null });
    await updateDoc(ref, { updatedAt: new Date(), weight: 20 });
  });

  it("allows deleting one and several (handleDeleteAssessment, handleConfirmBulkDelete)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const first = await seedAssessment(uid, semesterId);
    const second = await seedAssessment(uid, semesterId);
    await deleteDoc(assessmentRef(db, uid, semesterId, first));
    await deleteDoc(assessmentRef(db, uid, semesterId, second));
  });

  it("allows moving an assessment to the outline's date (assessmentMoves moveAssessments)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const savedMoved = await seedAssessment(uid, semesterId, {
      assignmentName: "Midterm",
      dueDate: "2026-11-02",
      dueTime: "18:00",
      weight: 25,
      status: "Submitted",
      mark: 88,
      notes: "<p>Chapters 1 to 4</p>",
      bestOf: { group: "exams", count: 1 },
    });
    const copyMoved = await seedAssessment(uid, semesterId, {
      assignmentName: "Midterm",
      dueDate: "2026-11-09",
      dueTime: "19:00",
      weight: 25,
      status: "Not started",
      sourceFile: "outline.pdf",
    });
    const savedSkipped = await seedAssessment(uid, semesterId, {
      assignmentName: "Lab 2",
      dueDate: "2026-11-12",
      dueTime: "23:59",
      weight: 10,
      status: "Not started",
    });
    const copySkipped = await seedAssessment(uid, semesterId, {
      assignmentName: "Lab 2",
      dueDate: "2026-11-15",
      dueTime: "23:59",
      weight: 10,
      status: "Not started",
      notes: "<p>Started</p>",
      sourceFile: "outline.pdf",
    });

    await runTransaction(db, async (transaction) => {
      const savedMovedRef = assessmentRef(db, uid, semesterId, savedMoved);
      const copyMovedRef = assessmentRef(db, uid, semesterId, copyMoved);
      const savedSkippedRef = assessmentRef(db, uid, semesterId, savedSkipped);
      const copySkippedRef = assessmentRef(db, uid, semesterId, copySkipped);
      const [, copyMovedSnap] = await Promise.all([
        transaction.get(savedMovedRef),
        transaction.get(copyMovedRef),
        transaction.get(savedSkippedRef),
        transaction.get(copySkippedRef),
      ]);
      transaction.update(savedMovedRef, {
        dueDate: "2026-11-09",
        dueTime: "19:00",
        updatedAt: serverTimestamp(),
      });
      if (copyMovedSnap.exists()) transaction.delete(copyMovedRef);
    });

    const [movedSnap, movedCopySnap, skippedSnap, skippedCopySnap] = await Promise.all([
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${savedMoved}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${copyMoved}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${savedSkipped}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${copySkipped}`).get(),
    ]);
    expect(movedSnap.get("dueDate")).toBe("2026-11-09");
    expect(movedSnap.get("dueTime")).toBe("19:00");
    expect(movedSnap.get("mark")).toBe(88);
    expect(movedSnap.get("notes")).toBe("<p>Chapters 1 to 4</p>");
    expect(movedSnap.get("status")).toBe("Submitted");
    expect(movedSnap.get("weight")).toBe(25);
    expect(movedSnap.get("bestOf")).toEqual({ group: "exams", count: 1 });
    expect(movedCopySnap.exists).toBe(false);
    expect(skippedSnap.get("dueDate")).toBe("2026-11-12");
    expect(skippedCopySnap.exists).toBe(true);
    expect(skippedCopySnap.get("notes")).toBe("<p>Started</p>");
  });

  it("allows giving a saved assessment with no date the outline's date (assessmentMoves moveAssessments)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const saved = await seedAssessment(uid, semesterId, {
      assignmentName: "Final exam",
      dateAsWritten: "TBA (exam period)",
      status: "In progress",
      mark: 70,
      notes: "<p>Bring a calculator</p>",
    });
    const copy = await seedAssessment(uid, semesterId, {
      assignmentName: "Final exam",
      dueDate: "2026-12-12",
      dueTime: "19:00",
      needsReview: false,
      sourceFile: "outline.pdf",
    });

    await runTransaction(db, async (transaction) => {
      const savedRef = assessmentRef(db, uid, semesterId, saved);
      const copyRef = assessmentRef(db, uid, semesterId, copy);
      await Promise.all([transaction.get(savedRef), transaction.get(copyRef)]);
      transaction.update(savedRef, {
        dueDate: "2026-12-12",
        dueTime: "19:00",
        needsReview: deleteField(),
        dateAsWritten: deleteField(),
        updatedAt: serverTimestamp(),
      });
      transaction.delete(copyRef);
    });

    const [savedSnap, copySnap] = await Promise.all(
      [saved, copy].map((id) =>
        admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`).get(),
      ),
    );
    expect(savedSnap.get("needsReview")).toBeUndefined();
    expect(savedSnap.get("dateAsWritten")).toBeUndefined();
    expect(savedSnap.get("dueDate")).toBe("2026-12-12");
    expect(savedSnap.get("mark")).toBe(70);
    expect(savedSnap.get("notes")).toBe("<p>Bring a calculator</p>");
    expect(savedSnap.get("status")).toBe("In progress");
    expect(copySnap.exists).toBe(false);
  });

  it("allows an update of a course and its undo (courseUpdates apply and undo)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const flagged = await seedAssessment(uid, semesterId, {
      assignmentName: "Final exam",
      weight: 40,
      dateAsWritten: "TBA",
      mark: 70,
      sourceFile: "outline.pdf",
    });
    const dropped = await seedAssessment(uid, semesterId, {
      assignmentName: "Lab",
      needsReview: false,
      notes: "<p>Mine</p>",
      sourceFile: "outline.pdf",
    });
    const ref = (id: string) => assessmentRef(db, uid, semesterId, id);
    const dated = ref(randomUUID());
    const undated = ref(randomUUID());
    const replacement = ref(randomUUID());
    const added = {
      courseName: "CIS 3760",
      assignmentName: "Essay",
      dueDate: "2026-11-20",
      dueTime: "23:59",
      weight: 5,
      status: "Not started",
      bestOf: { group: "essays", count: 1 },
      createdAt: serverTimestamp(),
    };
    let flaggedBefore: Record<string, unknown> = {};
    let droppedBefore: Record<string, unknown> = {};

    await runTransaction(db, async (transaction) => {
      flaggedBefore = (await transaction.get(ref(flagged))).data()!;
      droppedBefore = (await transaction.get(ref(dropped))).data()!;
      await transaction.get(dated);
      await transaction.get(undated);
      transaction.update(ref(flagged), {
        dueDate: "2026-12-12",
        dueTime: "19:00",
        needsReview: deleteField(),
        dateAsWritten: deleteField(),
        weight: 35,
        updatedAt: serverTimestamp(),
      });
      transaction.set(dated, added);
      transaction.set(undated, {
        ...added,
        assignmentName: "Presentation",
        needsReview: true,
        dateAsWritten: "TBA",
      });
      transaction.delete(ref(dropped));
    });

    await runTransaction(db, async (transaction) => {
      const current = (await transaction.get(ref(flagged))).data()!;
      await transaction.get(replacement);
      await transaction.get(dated);
      await transaction.get(ref(dropped));
      transaction.set(replacement, {
        ...restorableAssessment({
          ...current,
          dueDate: flaggedBefore.dueDate,
          dueTime: flaggedBefore.dueTime,
          weight: flaggedBefore.weight,
          needsReview: true,
          dateAsWritten: flaggedBefore.dateAsWritten,
        }),
        updatedAt: serverTimestamp(),
      });
      transaction.delete(ref(flagged));
      transaction.delete(dated);
      transaction.set(ref(dropped), restorableAssessment(droppedBefore));
    });

    const read = (id: string) =>
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`).get();
    const [old, back, gone, kept, restored] = await Promise.all(
      [flagged, replacement.id, dated.id, undated.id, dropped].map(read),
    );
    expect(old.exists).toBe(false);
    expect(back.data()).toMatchObject({
      dueDate: "2026-10-30",
      weight: 40,
      needsReview: true,
      dateAsWritten: "TBA",
      mark: 70,
    });
    expect(gone.exists).toBe(false);
    expect(kept.get("dateAsWritten")).toBe("TBA");
    expect(restored.get("notes")).toBe("<p>Mine</p>");
  });

  it("allows putting an update's date and weight back (courseUpdates undoCourseUpdate)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId, { needsReview: false });
    const ref = assessmentRef(db, uid, semesterId, id);
    await runTransaction(db, async (transaction) => {
      await transaction.get(ref);
      transaction.update(ref, {
        dueDate: "2026-10-30",
        dueTime: deleteField(),
        weight: deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
  });

  it("denies the doc's own ID as a field", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    await expectDenied(updateDoc(assessmentRef(db, uid, semesterId, id), { id }));
  });

  it("allows undoing a delete with the doc as it was (useUndoableDelete)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId, {
      sourceFile: "outline.pdf",
      notes: "Chapters 1 to 4",
      mark: null,
      isBonus: true,
      dateAsWritten: "TBA (exam period)",
    });
    const ref = assessmentRef(db, uid, semesterId, id);
    const deleted = (await getDoc(ref)).data();
    const batch = writeBatch(db);
    batch.delete(ref);
    await batch.commit();
    const undo = writeBatch(db);
    undo.set(ref, restorableAssessment(deleted ?? {}));
    await undo.commit();
    const restored = await admin
      .doc(`users/${uid}/semesters/${semesterId}/assessments/${id}`)
      .get();
    expect(restored.get("needsReview")).toBe(true);
    expect(restored.get("dateAsWritten")).toBe("TBA (exam period)");
    expect(restored.get("isBonus")).toBe(true);
    expect(restored.get("notes")).toBe("Chapters 1 to 4");
    expect(restored.get("sourceFile")).toBeUndefined();
  });

  it("allows creating with dateAsWritten up to the cap and denies over-cap, non-string or updated values", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const base = {
      courseName: "CIS 3760",
      assignmentName: "Final",
      dueDate: "2026-11-02",
      dueTime: "23:59",
      weight: 25,
      status: "Not started",
      needsReview: true,
    };

    const allowedValues = [
      "",
      longText(120),
      "\u00e9".repeat(120),
      cleanDateWording("\u{1F4C5}".repeat(200)),
    ];
    for (let i = 0; i < allowedValues.length; i++) {
      await setDoc(assessmentRef(db, uid, semesterId, `wording-ok-${i}`), {
        ...base,
        dateAsWritten: allowedValues[i],
      });
    }

    const deniedValues: unknown[] = [longText(121), 42, null, { raw: "TBA" }];
    for (let i = 0; i < deniedValues.length; i++) {
      await expectDenied(
        setDoc(assessmentRef(db, uid, semesterId, `wording-bad-${i}`), {
          ...base,
          dateAsWritten: deniedValues[i],
        }),
      );
    }

    const existingWithout = await seedAssessment(uid, semesterId);
    await expectDenied(
      updateDoc(assessmentRef(db, uid, semesterId, existingWithout), { dateAsWritten: "TBA" }),
    );
    const existingWith = await seedAssessment(uid, semesterId, { dateAsWritten: "TBA" });
    await expectDenied(
      updateDoc(assessmentRef(db, uid, semesterId, existingWith), { dateAsWritten: "Week 5" }),
    );
  });

  it("denies a new doc with the review flag off, or with the upload's own fields", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const fields = {
      courseName: "CIS 3760",
      assignmentName: "Lab 1",
      dueDate: "2026-11-02",
      dueTime: "23:59",
      weight: 5,
      status: "Not started",
    };
    const ref = assessmentRef(db, uid, semesterId, "new");
    await expectDenied(setDoc(ref, { ...fields, needsReview: false }));
    await expectDenied(setDoc(ref, { ...fields, sourceFile: "outline.pdf" }));
  });

  it("denies the review flag set by the client (only the upload sets it)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId, { needsReview: false });
    await expectDenied(updateDoc(assessmentRef(db, uid, semesterId, id), { needsReview: true }));
  });

  it("denies an unknown status, wrong types and oversize text", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    const ref = assessmentRef(db, uid, semesterId, id);
    await expectDenied(updateDoc(ref, { status: "Done" }));
    await expectDenied(updateDoc(ref, { weight: "20" }));
    await expectDenied(updateDoc(ref, { mark: "A" }));
    await expectDenied(updateDoc(ref, { dueDate: 20261030 }));
    await expectDenied(updateDoc(ref, { notes: longText(100_001) }));
    await expectDenied(updateDoc(ref, { courseName: longText(501) }));
    await expectDenied(updateDoc(ref, { assignmentName: longText(501) }));
    await expectDenied(updateDoc(ref, { dueTime: longText(33) }));
    await expectDenied(updateDoc(ref, { grade: 90 }));
    for (const bad of ["yes", 1, null]) {
      await expectDenied(updateDoc(ref, { isBonus: bad }));
      await expectDenied(
        setDoc(assessmentRef(db, uid, semesterId, `bad-bonus-${String(bad)}`), {
          courseName: "CIS 3760",
          assignmentName: "Quiz",
          dueDate: "2026-11-02",
          dueTime: "23:59",
          weight: 5,
          isBonus: bad,
          status: "Not started",
        }),
      );
    }
  });

  it("allows best-of group create, batch save, count change, removal and undo (useAssessmentWrites saveBestOf)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);

    // Create with a best-of group
    const createdRef = assessmentRef(db, uid, semesterId, "quiz-created");
    await setDoc(createdRef, {
      courseName: "CIS 3760",
      assignmentName: "Quiz 0",
      dueDate: "2026-10-01",
      dueTime: "23:59",
      weight: 2.5,
      bestOf: { group: "quizzes", count: 8 },
      status: "Not started",
      createdAt: new Date(),
    });

    // 10-doc batch assigning a group
    const ids = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        seedAssessment(uid, semesterId, { assignmentName: `Quiz ${i + 1}`, weight: 2.5 }),
      ),
    );
    const assignBatch = writeBatch(db);
    for (const id of ids) {
      assignBatch.update(assessmentRef(db, uid, semesterId, id), {
        bestOf: { group: "quizzes", count: 8 },
        updatedAt: serverTimestamp(),
      });
    }
    await assignBatch.commit();

    // Count change and removal
    const changeBatch = writeBatch(db);
    changeBatch.update(assessmentRef(db, uid, semesterId, ids[0]), {
      bestOf: { group: "quizzes", count: 7 },
      updatedAt: serverTimestamp(),
    });
    changeBatch.update(assessmentRef(db, uid, semesterId, ids[1]), {
      bestOf: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await changeBatch.commit();

    // Delete and undo restoring bestOf
    const ref = assessmentRef(db, uid, semesterId, ids[0]);
    const deleted = (await getDoc(ref)).data();
    await deleteDoc(ref);
    const undo = writeBatch(db);
    undo.set(ref, restorableAssessment(deleted ?? {}));
    await undo.commit();
    const restored = await admin
      .doc(`users/${uid}/semesters/${semesterId}/assessments/${ids[0]}`)
      .get();
    expect(restored.get("bestOf")).toEqual({ group: "quizzes", count: 7 });
  });

  it("denies invalid bestOf maps on create and update", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    const ref = assessmentRef(db, uid, semesterId, id);
    const base = {
      courseName: "CIS 3760",
      assignmentName: "Quiz 1",
      dueDate: "2026-10-02",
      dueTime: "23:59",
      weight: 2.5,
      status: "Not started",
    };

    const badValues: unknown[] = [
      null,
      "quizzes",
      {},
      { group: "quizzes" },
      { count: 8 },
      { group: "quizzes", count: 8, of: 10 },
      { group: "", count: 8 },
      { group: longText(201), count: 8 },
      { group: "quizzes", count: 0 },
      { group: "quizzes", count: 101 },
      { group: "quizzes", count: 2.5 },
      { group: "quizzes", count: "8" },
      { group: "quizzes", count: null },
    ];

    for (let i = 0; i < badValues.length; i++) {
      const bad = badValues[i];
      await expectDenied(updateDoc(ref, { bestOf: bad }));
      await expectDenied(
        setDoc(assessmentRef(db, uid, semesterId, `bad-bestof-${i}`), {
          ...base,
          bestOf: bad,
        }),
      );
    }
  });

  it("denies another user's assessments", async () => {
    const { uid } = newUser();
    const semesterId = await seedSemester(uid);
    const id = await seedAssessment(uid, semesterId);
    const other = clientAs(`user-${randomUUID()}`);
    await expectDenied(getDoc(assessmentRef(other, uid, semesterId, id)));
    await expectDenied(updateDoc(assessmentRef(other, uid, semesterId, id), { status: "Missed" }));
    await expectDenied(deleteDoc(assessmentRef(other, uid, semesterId, id)));
  });
});

describe("users/{uid}/semesters/{semesterId}/coursePreferences/{prefsId}", () => {
  // IDs come from coursePreferencesDocId: the name itself, or an escaped one
  const prefsRef = (db: Firestore, uid: string, semesterId: string, id: string) =>
    doc(db, "users", uid, "semesters", semesterId, "coursePreferences", id);

  it("allows a color pick, first and again (useCourseColors setCourseColor)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const ref = prefsRef(db, uid, semesterId, "%MATH%2FSTAT 2050");
    await setDoc(ref, { color: "#2563EB" }, { merge: true });
    await setDoc(ref, { color: "#B45309" }, { merge: true });
  });

  it("allows a target grade, first and again (useCourseColors setCourseTarget)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const ref = prefsRef(db, uid, semesterId, "CIS 3760");
    await setDoc(ref, { targetGrade: 80 }, { merge: true });
    await setDoc(ref, { targetGrade: 0 }, { merge: true });
  });

  /** The rename's reads and batch (useCourseRename renameCourse); each name comes with its doc ID. */
  async function renameCourse(
    db: Firestore,
    uid: string,
    semesterId: string,
    from: { name: string; id: string },
    to: { name: string; id: string },
    isAgreed = false,
  ) {
    const assessments = collection(db, "users", uid, "semesters", semesterId, "assessments");
    const [snapshot, oldPrefs, newPrefs] = await Promise.all([
      getDocsFromServer(query(assessments, orderBy("courseName"))),
      getDoc(prefsRef(db, uid, semesterId, from.id)),
      getDoc(prefsRef(db, uid, semesterId, to.id)),
    ]);
    const plan = planCourseRename(
      snapshot.docs.map((found) => assessmentFromDoc(found.id, found.data())),
      from.name,
      to.name,
      isAgreed,
      () => doc(assessments).id,
    );
    if ("ask" in plan) return plan;
    const batch = writeBatch(db);
    for (const { id, ...fields } of plan.moves) {
      batch.update(doc(assessments, id), { ...fields, updatedAt: new Date() });
    }
    if (oldPrefs.exists()) {
      const existing = plan.joinsCourse ? newPrefs.data() : undefined;
      batch.set(newPrefs.ref, mergeCoursePreferences(existing, oldPrefs.data()));
      batch.delete(oldPrefs.ref);
    }
    await batch.commit();
    return plan;
  }

  it("allows a course rename: assessments and the preferences move (useCourseRename)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    await seedAssessment(uid, semesterId, { courseName: "MATH 2050" });
    await admin
      .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/MATH 2050`)
      .set({ color: "#2563EB", targetGrade: 75 });

    await renameCourse(
      db,
      uid,
      semesterId,
      { name: "MATH 2050", id: "MATH 2050" },
      { name: "MATH/STAT 2050", id: "%MATH%2FSTAT 2050" },
    );
  });

  it("allows a rename to a course that exists, which keeps its own values (useCourseRename)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    await seedAssessment(uid, semesterId, { courseName: "MATH 2050" });
    await seedAssessment(uid, semesterId, { courseName: "STAT 2050" });
    await admin
      .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/MATH 2050`)
      .set({ color: "#2563EB", targetGrade: 75 });
    await admin
      .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/STAT 2050`)
      .set({ color: "#B45309" });

    await renameCourse(
      db,
      uid,
      semesterId,
      { name: "MATH 2050", id: "MATH 2050" },
      { name: "STAT 2050", id: "STAT 2050" },
      true,
    );

    const [oldSnap, newSnap] = await Promise.all([
      admin.doc(`users/${uid}/semesters/${semesterId}/coursePreferences/MATH 2050`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/coursePreferences/STAT 2050`).get(),
    ]);
    expect(oldSnap.exists).toBe(false);
    expect(newSnap.data()).toEqual({ color: "#B45309", targetGrade: 75 });
  });

  it("allows merging two courses with the same best-of group label under separate keys (useCourseRename)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const movedFirst = await seedAssessment(uid, semesterId, {
      courseName: "MATH 2050",
      assignmentName: "Quiz 1",
      bestOf: { group: "quizzes", count: 2 },
    });
    const movedSecond = await seedAssessment(uid, semesterId, {
      courseName: "MATH 2050",
      assignmentName: "Quiz 2",
      bestOf: { group: "quizzes", count: 2 },
    });
    const kept = await seedAssessment(uid, semesterId, {
      courseName: "STAT 2050",
      assignmentName: "Quiz 1",
      bestOf: { group: "quizzes", count: 3 },
    });

    await renameCourse(
      db,
      uid,
      semesterId,
      { name: "MATH 2050", id: "MATH 2050" },
      { name: "STAT 2050", id: "STAT 2050" },
      true,
    );

    const [movedFirstSnap, movedSecondSnap, keptSnap] = await Promise.all([
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${movedFirst}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${movedSecond}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${kept}`).get(),
    ]);
    expect(movedFirstSnap.get("courseName")).toBe("STAT 2050");
    expect(movedSecondSnap.get("courseName")).toBe("STAT 2050");
    expect(keptSnap.get("bestOf")).toEqual({ group: "quizzes", count: 3 });
    expect(movedFirstSnap.get("bestOf")).toEqual(movedSecondSnap.get("bestOf"));
    expect(movedFirstSnap.get("bestOf").count).toBe(2);
    expect(movedFirstSnap.get("bestOf").group).not.toBe("quizzes");
  });

  it("leaves assessments and preferences unchanged when a merge wasn't agreed (useCourseRename)", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const fromId = await seedAssessment(uid, semesterId, {
      courseName: "MATH 2050",
      bestOf: { group: "quizzes", count: 2 },
    });
    const toId = await seedAssessment(uid, semesterId, {
      courseName: "STAT 2050",
      bestOf: { group: "quizzes", count: 3 },
    });
    await admin
      .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/MATH 2050`)
      .set({ color: "#2563EB", targetGrade: 75 });
    await admin
      .doc(`users/${uid}/semesters/${semesterId}/coursePreferences/STAT 2050`)
      .set({ color: "#B45309" });

    const result = await renameCourse(
      db,
      uid,
      semesterId,
      { name: "MATH 2050", id: "MATH 2050" },
      { name: "STAT 2050", id: "STAT 2050" },
      false,
    );
    expect(result).toEqual({ ask: "STAT 2050" });

    const [fromSnap, toSnap, oldPrefsSnap, newPrefsSnap] = await Promise.all([
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${fromId}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/assessments/${toId}`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/coursePreferences/MATH 2050`).get(),
      admin.doc(`users/${uid}/semesters/${semesterId}/coursePreferences/STAT 2050`).get(),
    ]);
    expect(fromSnap.get("courseName")).toBe("MATH 2050");
    expect(fromSnap.get("bestOf")).toEqual({ group: "quizzes", count: 2 });
    expect(toSnap.get("courseName")).toBe("STAT 2050");
    expect(toSnap.get("bestOf")).toEqual({ group: "quizzes", count: 3 });
    expect(oldPrefsSnap.data()).toEqual({ color: "#2563EB", targetGrade: 75 });
    expect(newPrefsSnap.data()).toEqual({ color: "#B45309" });
  });

  it("allows the rename's empty doc, when the old one held no valid value", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    await setDoc(prefsRef(db, uid, semesterId, "MATH 2050"), {});
  });

  it("denies a color that isn't #RRGGBB, a non-number target and other keys", async () => {
    const { uid, db } = newUser();
    const semesterId = await seedSemester(uid);
    const ref = prefsRef(db, uid, semesterId, "CIS 3760");
    await expectDenied(setDoc(ref, { color: "red" }, { merge: true }));
    await expectDenied(setDoc(ref, { color: "#12345" }, { merge: true }));
    await expectDenied(setDoc(ref, { color: "#2563EB; x" }, { merge: true }));
    await expectDenied(setDoc(ref, { targetGrade: "80" }, { merge: true }));
    await expectDenied(setDoc(ref, { courseName: "CIS 3760" }, { merge: true }));
  });

  it("denies another user's preferences", async () => {
    const { uid } = newUser();
    const semesterId = await seedSemester(uid);
    const other = clientAs(`user-${randomUUID()}`);
    await expectDenied(
      getDocs(collection(other, "users", uid, "semesters", semesterId, "coursePreferences")),
    );
    await expectDenied(setDoc(prefsRef(other, uid, semesterId, "CIS 3760"), { color: "#2563EB" }));
  });
});

describe("server-only and unused paths", () => {
  it("denies every client read and write of the server's collections", async () => {
    const { uid, db } = newUser();
    await seedUser(uid);
    const serverDocs = [
      doc(db, "welcomeEmails", uid),
      doc(db, "cronRuns", "2026-10-16"),
      doc(db, "notifications", `${uid}_a1_2026-10-16`),
      doc(db, "emailVerifications", uid),
      doc(db, "calendarLinks", uid),
      doc(db, "migrations", "d11-existing-addresses"),
      doc(db, "uploadUsage", `${uid}_2026-10-19`),
    ];
    for (const ref of serverDocs) {
      await admin.doc(ref.path).set({ seeded: true });
      await expectDenied(getDoc(ref));
      await expectDenied(setDoc(ref, { status: "sent" }));
      await expectDenied(deleteDoc(ref));
    }
  });

  it("denies the collections nothing uses any more (documents, courses)", async () => {
    const { uid, db } = newUser();
    await expectDenied(setDoc(doc(db, "users", uid, "documents", "outline"), { name: "x" }));
    await expectDenied(setDoc(doc(db, "users", uid, "courses", "cis3760"), { name: "x" }));
    await expectDenied(getDocs(collection(db, "users", uid, "documents")));
  });
});

describe("the sample account of `npm run dev:local` (scripts/sample-student.mjs)", () => {
  it("holds only docs the app itself could have written", async () => {
    const { uid, db } = newUser();
    const [user, ...rest] = sampleDocs(new Date(), "America/Toronto");
    await setDoc(doc(db, "users", uid), { ...user.data, nextReminderAt: serverTimestamp() });
    for (const { path, data } of rest) await setDoc(doc(db, `users/${uid}/${path}`), data);
    expect(rest.length).toBeGreaterThan(20);
  });
});
