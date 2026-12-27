import type { DocumentData } from "firebase/firestore";

export interface DeletedDoc {
  id: string;
  data: DocumentData;
}

export interface DeleteNotice {
  message: string;
  isError: boolean;
  /** What the button that restores says; null when there is nothing to restore. */
  action: "Undo" | "Try again" | null;
  /** Stays until it is used or dismissed: there is a list to look over first. */
  stays?: true;
}

type Restore = (docs: DeletedDoc[]) => Promise<void>;

interface Entry {
  /** What was deleted, as the notices name it. */
  label: string;
  docs: DeletedDoc[];
  restore: Restore;
  isRestoring: boolean;
  /** Null while hidden: a restore still running, with nothing to say unless it is refused. */
  notice: DeleteNotice | null;
}

export interface DeleteUndo {
  deleted: (docs: DeletedDoc[], label: string, restore: Restore) => void;
  deleteFailed: () => void;
  undo: () => Promise<void>;
  dismiss: () => void;
}

/** A refused undo: its notice holds the last copy, so it must not leave by itself. */
export const isOnlyWayBack = (notice: DeleteNotice): boolean =>
  notice.isError && notice.action !== null;

export function createDeleteUndo(onChange: (notice: DeleteNotice | null) => void): DeleteUndo {
  let entries: Entry[] = [];
  const shown = () => entries.findLast((entry) => entry.notice !== null);
  // The entry's own object, so a restore that settles out of sight doesn't restart the timer or
  // move the focus of the notice on screen
  const publish = () => onChange(shown()?.notice ?? null);

  const add = (entry: Entry) => {
    const ids = new Set(entry.docs.map(({ id }) => id));
    entries = entries.filter(
      (held) => held.isRestoring || (held.notice !== null && isOnlyWayBack(held.notice)),
    );
    for (const held of entries) {
      if (held.isRestoring) held.notice = null;
      // Deleted again while its undo was running: the newer copy is the one to restore
      held.docs = held.docs.filter(({ id }) => !ids.has(id));
    }
    entries.push(entry);
    publish();
  };

  return {
    deleted(docs, label, restore) {
      add({
        label,
        docs,
        restore,
        isRestoring: false,
        notice: { message: `Deleted ${label}`, isError: false, action: "Undo" },
      });
    },

    deleteFailed() {
      add({
        label: "",
        docs: [],
        restore: () => Promise.resolve(),
        isRestoring: false,
        notice: { message: "Couldn't delete. Try again.", isError: true, action: null },
      });
    },

    async undo() {
      const entry = shown();
      if (!entry || !entry.notice?.action || entry.isRestoring) return;
      entry.isRestoring = true;
      entry.notice = {
        message: `Bringing back ${entry.label}`,
        isError: false,
        action: entry.notice.action,
      };
      publish();

      let restored = false;
      try {
        await entry.restore(entry.docs);
        restored = true;
      } catch (error) {
        console.error("Error restoring assessments:", error);
      }

      entry.isRestoring = false;
      if (restored || entry.docs.length === 0) {
        entries = entries.filter((held) => held !== entry);
      } else {
        entry.notice = {
          message: `Couldn't bring back ${entry.label}`,
          isError: true,
          action: "Try again",
        };
      }
      publish();
    },

    dismiss() {
      const entry = shown();
      if (!entry) return;
      if (entry.isRestoring) {
        entry.notice = null;
      } else {
        entries = entries.filter((held) => held !== entry);
      }
      publish();
    },
  };
}
