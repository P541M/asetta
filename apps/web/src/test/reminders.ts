import { FieldValue, type Firestore, type QueryDocumentSnapshot } from "firebase-admin/firestore";

export type Doc = Record<string, unknown>;

/** The time of the nth half-hourly run from 9:30 in Toronto on October 19. */
export const runTime = (run: number) => new Date(Date.UTC(2026, 9, 19, 13, 30 + 30 * run));

/** The `notifications` collection in memory: only the calls `sendReminders` makes. */
export function fakeRecords(initial: Record<string, Doc> = {}) {
  const records = new Map(Object.entries(initial));
  const write = (id: string, changes: Doc) => {
    const merged = { ...records.get(id), ...changes };
    for (const [key, value] of Object.entries(merged)) {
      if (value instanceof FieldValue) delete merged[key];
    }
    records.set(id, merged);
  };
  type Ref = { id: string };
  const getAll = async (...refs: Ref[]) =>
    refs.map(({ id }) => {
      const data = records.get(id);
      return { exists: data !== undefined, get: (key: string) => data?.[key] };
    });
  // One transaction at a time, as Firestore's locks make two over the same records
  let last: Promise<unknown> = Promise.resolve();
  const db = {
    collection: () => ({ doc: (id: string) => ({ id }) }),
    getAll,
    runTransaction: (run: (transaction: unknown) => Promise<unknown>) =>
      (last = last.then(() => run({ getAll, set: (ref: Ref, data: Doc) => write(ref.id, data) }))),
    batch: () => {
      const updates: [string, Doc][] = [];
      return {
        update: (ref: Ref, changes: Doc) => updates.push([ref.id, changes]),
        commit: async () => updates.forEach(([id, changes]) => write(id, changes)),
      };
    },
  };
  return { db: db as unknown as Firestore, records };
}

export interface FakeAssessment {
  id: string;
  data: Doc;
}

export interface FakeStudentOptions {
  userData?: Doc;
  semesters?: FakeAssessment[][];
  readError?: Error;
  onUpdate?: (nextReminderAt: Date) => void;
}

/** One fake student user doc, recording its assessment queries and `nextReminderAt` updates. */
export function fakeStudent(uid: string, options: FakeStudentOptions = {}) {
  const userData: Doc = {
    timeZone: "America/Toronto",
    emailNotifications: true,
    hasConsentedToNotifications: true,
    notificationDaysBefore: 2,
    email: `${uid}@example.test`,
    verifiedEmail: `${uid}@example.test`,
    ...options.userData,
  };
  const semesters = options.semesters ?? [
    [
      {
        id: "a1",
        data: {
          dueDate: "2026-10-21",
          dueTime: "23:59",
          status: "Not started",
          assignmentName: `Lab ${uid}`,
          courseName: "CIS 3760",
        },
      },
    ],
  ];
  const updates: Date[] = [];
  const whereCalls: [string, string, unknown][] = [];
  const selectCalls: string[][] = [];
  let semesterReads = 0;

  const result = (docs: unknown[]) => ({ size: docs.length, docs });
  const assessmentsQuery = (items: FakeAssessment[]) => {
    const query = {
      where: (field: string, operator: string, value: unknown) => {
        whereCalls.push([field, operator, value]);
        return query;
      },
      select: (...fields: string[]) => {
        selectCalls.push(fields);
        return query;
      },
      get: async () => result(items.map(({ id, data }) => ({ id, data: () => data }))),
    };
    return query;
  };

  const doc = {
    id: uid,
    data: () => userData,
    ref: {
      collection: () => ({
        select: () => ({
          get: async () => {
            semesterReads++;
            if (options.readError) throw options.readError;
            return result(
              semesters.map((items) => ({
                ref: { collection: () => assessmentsQuery(items) },
              })),
            );
          },
        }),
      }),
      update: async (changes: { nextReminderAt: Date }) => {
        updates.push(changes.nextReminderAt);
        options.onUpdate?.(changes.nextReminderAt);
      },
    },
  } as unknown as QueryDocumentSnapshot;

  return {
    doc,
    updates,
    whereCalls,
    selectCalls,
    get semesterReads() {
      return semesterReads;
    },
  };
}
