import { FieldPath, type Firestore } from "firebase-admin/firestore";

export type FakeDocData = Record<string, unknown>;

const collectionOf = (path: string): string => {
  const parts = path.split("/");
  return parts[parts.length - 2] ?? "";
};

const idOf = (path: string): string => {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? "";
};

const pickFields = (data: FakeDocData, fields: readonly string[] | undefined): FakeDocData => {
  if (!fields) return { ...data };
  const picked: FakeDocData = {};
  for (const field of fields) {
    if (field in data) picked[field] = data[field];
  }
  return picked;
};

const isReadOptions = (value: unknown): value is { fieldMask?: string[] } =>
  typeof value === "object" && value !== null && "fieldMask" in value;

/**
 * In-memory Firestore fake for the calendar link and feed tests. Supports only the admin SDK
 * calls those modules and `deleteAccountData` make, honours `select()` and `fieldMask`, counts
 * reads per collection, and lets a test inject an action right before a transaction runs.
 */
export function fakeCalendarFirestore(initial: Record<string, FakeDocData> = {}) {
  const store = new Map<string, FakeDocData>(
    Object.entries(initial).map(([path, data]) => [path, { ...data }]),
  );
  const reads: Record<string, number> = {};
  const selectCalls: { collection: string; fields: string[] }[] = [];
  let beforeNextTransaction: (() => void | Promise<void>) | null = null;
  let forceError: Error | null = null;

  const countRead = (collection: string, count = 1) => {
    reads[collection] = (reads[collection] ?? 0) + count;
  };

  const checkError = () => {
    if (forceError) throw forceError;
  };

  const makeSnapshot = (path: string, fields?: readonly string[]) => {
    const raw = store.get(path);
    const data = raw ? pickFields(raw, fields) : undefined;
    return {
      id: idOf(path),
      exists: raw !== undefined,
      ref: makeDocRef(path),
      data: () => (data ? { ...data } : undefined),
      get: (field: string) => data?.[field],
    };
  };

  interface FakeDocRef {
    id: string;
    path: string;
    get: () => Promise<ReturnType<typeof makeSnapshot>>;
    set: (data: FakeDocData) => Promise<void>;
    update: (data: FakeDocData) => Promise<void>;
    delete: () => Promise<void>;
    collection: (name: string) => ReturnType<typeof makeCollection>;
  }

  function makeDocRef(path: string): FakeDocRef {
    return {
      id: idOf(path),
      path,
      get: async () => {
        checkError();
        countRead(collectionOf(path));
        return makeSnapshot(path);
      },
      set: async (data: FakeDocData) => {
        checkError();
        store.set(path, { ...data });
      },
      update: async (data: FakeDocData) => {
        checkError();
        const existing = store.get(path);
        if (!existing) throw Object.assign(new Error(`No document at ${path}`), { code: 5 });
        store.set(path, { ...existing, ...data });
      },
      delete: async () => {
        checkError();
        store.delete(path);
      },
      collection: (name: string) => makeCollection(`${path}/${name}`),
    };
  }

  type Filter = { field: string | FieldPath; op: string; value: unknown };

  function makeCollection(colPath: string) {
    const colName = colPath.split("/").pop() ?? colPath;

    const buildQuery = (
      filters: Filter[],
      selected: string[] | undefined,
      maxDocs: number | undefined,
    ) => ({
      where: (field: string | FieldPath, op: string, value: unknown) =>
        buildQuery([...filters, { field, op, value }], selected, maxDocs),
      limit: (n: number) => buildQuery(filters, selected, n),
      select: (...fields: string[]) => {
        selectCalls.push({ collection: colName, fields });
        return buildQuery(filters, fields, maxDocs);
      },
      get: async () => {
        checkError();
        const prefix = `${colPath}/`;
        const matches: ReturnType<typeof makeSnapshot>[] = [];
        for (const [docPath, raw] of store.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const rest = docPath.slice(prefix.length);
          if (rest.includes("/")) continue;

          const passes = filters.every(({ field, op, value }) => {
            const actual = field instanceof FieldPath ? rest : raw[field];
            if (op === "==") return actual === value;
            if (op === ">=")
              return typeof actual === "string" && typeof value === "string" && actual >= value;
            if (op === "<")
              return typeof actual === "string" && typeof value === "string" && actual < value;
            return false;
          });
          if (passes) matches.push(makeSnapshot(docPath, selected));
        }
        const docs = maxDocs !== undefined ? matches.slice(0, maxDocs) : matches;
        countRead(colName, Math.max(docs.length, 1));
        return { empty: docs.length === 0, size: docs.length, docs };
      },
    });

    return {
      doc: (id: string) => makeDocRef(`${colPath}/${id}`),
      ...buildQuery([], undefined, undefined),
    };
  }

  const getAllImpl = async (...args: unknown[]) => {
    checkError();
    const last = args[args.length - 1];
    const fieldMask = isReadOptions(last) ? last.fieldMask : undefined;
    const refs = (isReadOptions(last) ? args.slice(0, -1) : args) as FakeDocRef[];
    return refs.map((ref) => {
      countRead(collectionOf(ref.path));
      return makeSnapshot(ref.path, fieldMask);
    });
  };

  const db = {
    doc: (path: string) => makeDocRef(path),
    collection: (path: string) => makeCollection(path),
    getAll: getAllImpl,
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      checkError();
      if (beforeNextTransaction) {
        const hook = beforeNextTransaction;
        beforeNextTransaction = null;
        await hook();
      }
      const writes: (() => void)[] = [];
      const tx = {
        get: async (ref: FakeDocRef) => ref.get(),
        getAll: getAllImpl,
        set: (ref: FakeDocRef, data: FakeDocData) => {
          writes.push(() => {
            store.set(ref.path, { ...data });
          });
        },
        update: (ref: FakeDocRef, data: FakeDocData) => {
          writes.push(() => {
            const existing = store.get(ref.path);
            if (!existing) {
              throw Object.assign(new Error(`No document to update: ${ref.path}`), { code: 5 });
            }
            store.set(ref.path, { ...existing, ...data });
          });
        },
      };
      const result = await fn(tx);
      for (const write of writes) write();
      return result;
    },
    recursiveDelete: async (ref: FakeDocRef) => {
      checkError();
      const prefix = `${ref.path}/`;
      for (const key of Array.from(store.keys())) {
        if (key === ref.path || key.startsWith(prefix)) store.delete(key);
      }
    },
    bulkWriter: () => {
      const pending: Promise<void>[] = [];
      return {
        delete: (ref: FakeDocRef) => {
          const p = ref.delete();
          pending.push(p);
          return p;
        },
        close: async () => {
          await Promise.allSettled(pending);
        },
      };
    },
  };

  return {
    db: db as unknown as Firestore,
    store,
    reads,
    selectCalls,
    resetReads: () => {
      for (const key of Object.keys(reads)) delete reads[key];
    },
    onBeforeNextTransaction: (fn: () => void | Promise<void>) => {
      beforeNextTransaction = fn;
    },
    setError: (error: Error | null) => {
      forceError = error;
    },
  };
}
