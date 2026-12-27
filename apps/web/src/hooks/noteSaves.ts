import { notesToRetry, type UnsavedNote } from "../utils/notes";
import { createSaveQueue, type AutoSaveStatus, type SaveQueue } from "./assessmentSaveQueue";

interface NoteEdit {
  notes: string | null;
  editedAt: Date;
}

export interface OpenedNote {
  semesterId: string;
  assessmentId: string;
  name: string;
  courseName: string;
  savedNotes: string | null;
}

/** A note whose save was refused and that no editor on screen shows. */
export interface RefusedNote extends UnsavedNote, OpenedNote {
  isSaving: boolean;
}

export interface NoteSaveState {
  refused: readonly RefusedNote[];
  /** The last refused note was saved after all, for the screen reader's announcement. */
  isSaved: boolean;
}

export interface NoteSavesDeps {
  /** The doc as saved, or undefined when it is gone. Rejects when it can't be read. */
  read: (path: string) => Promise<{ notes?: string | null; updatedAt?: unknown } | undefined>;
  write: (path: string, notes: string | null) => Promise<void>;
  onChange: () => void;
}

interface HeldNote extends OpenedNote {
  queue: SaveQueue<NoteEdit>;
  status: AutoSaveStatus;
  refused: NoteEdit | null;
  editedAt: Date | null;
  /** Its editor is on screen, and says itself what isn't saved. */
  isShown: boolean;
}

const isSettled = (note: HeldNote) => note.refused === null && note.status !== "saving";

/**
 * Every note with unsaved text, or with its editor open, by its doc's path. It lives outside the
 * editors, so a save refused after one closes still has the student's text to try again with. Each
 * note has its own queue (`assessmentSaveQueue` holds the rules).
 */
export function createNoteSaves(deps: NoteSavesDeps) {
  const notes = new Map<string, HeldNote>();
  let state: NoteSaveState = { refused: [], isSaved: false };

  const publish = (isSaved = state.isSaved) => {
    const refused: RefusedNote[] = [];
    for (const note of notes.values()) {
      if (note.refused === null || note.isShown) continue;
      const { semesterId, assessmentId, name, courseName, savedNotes, status } = note;
      refused.push({
        semesterId,
        assessmentId,
        name,
        courseName,
        savedNotes,
        notes: note.refused.notes,
        editedAt: note.refused.editedAt,
        isSaving: status === "saving",
      });
    }
    const next = isSaved && refused.length === 0;
    // Kept as it is otherwise, so a save that works renders nothing anew
    if (refused.length > 0 || state.refused.length > 0 || next !== state.isSaved) {
      state = { refused, isSaved: next };
    }
    deps.onChange();
  };

  const remove = (path: string) => {
    const note = notes.get(path);
    if (!note) return;
    // Out of the map first, so its queue's report of the cleared timer is ignored
    notes.delete(path);
    note.queue.keepOnly(new Set());
    publish();
  };

  const send = async (path: string, note: HeldNote, text: string | null) => {
    await deps.write(path, text);
    note.savedNotes = text;
  };

  const sendAgain = async (path: string, note: HeldNote, edit: NoteEdit) => {
    const saved = await deps.read(path);
    // Typed again while this waited: the newer text has a save of its own, and this one would
    // land after it
    if (notes.get(path) !== note || note.editedAt !== edit.editedAt) return;
    if (!saved) {
      remove(path);
      return;
    }
    await send(path, note, notesToRetry({ ...edit, savedNotes: note.savedNotes }, saved));
  };

  const hold = (path: string, opened: OpenedNote) => {
    const queue = createSaveQueue<NoteEdit>((next) => {
      if (notes.get(path) !== note) return;
      const wasRefused = note.refused !== null;
      note.status = next.status;
      note.refused = next.refused[path] ?? null;
      const isDone = !note.isShown && isSettled(note);
      if (isDone) notes.delete(path);
      publish((isDone && wasRefused) || state.isSaved);
    });
    const note: HeldNote = {
      ...opened,
      queue,
      status: "idle",
      refused: null,
      editedAt: null,
      isShown: true,
    };
    notes.set(path, note);
    return note;
  };

  return {
    /** An entry that is already there holds unsaved text, so what it knows of the server stays. */
    open: (path: string, opened: OpenedNote) => {
      const note = notes.get(path) ?? hold(path, opened);
      note.isShown = true;
      publish();
    },
    /** Writes what still waits, without waiting for the answer. */
    close: (path: string) => {
      const note = notes.get(path);
      if (!note) return;
      note.isShown = false;
      note.queue.flush();
      if (isSettled(note)) notes.delete(path);
      publish();
    },
    edit: (path: string, text: string | null) => {
      const note = notes.get(path);
      if (!note) return;
      const editedAt = new Date();
      note.editedAt = editedAt;
      note.queue.add(path, { notes: text, editedAt }, (edit) => send(path, note, edit.notes));
    },
    flush: () => {
      for (const note of Array.from(notes.values())) note.queue.flush();
    },
    retry: () => {
      for (const [path, note] of Array.from(notes)) {
        if (note.refused === null || note.isShown || note.status === "saving") continue;
        note.queue.add(path, note.refused, (edit) => sendAgain(path, note, edit));
        note.queue.flush();
      }
    },
    drop: (semesterId: string, assessmentIds: readonly string[]) => {
      for (const [path, note] of Array.from(notes)) {
        if (note.semesterId === semesterId && assessmentIds.includes(note.assessmentId)) {
          remove(path);
        }
      }
    },
    statusOf: (path: string): AutoSaveStatus => notes.get(path)?.status ?? "idle",
    hasRefused: () => Array.from(notes.values()).some((note) => note.refused !== null),
    state: () => state,
  };
}
