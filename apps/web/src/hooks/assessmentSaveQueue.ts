/** How long typing has to pause before an edit is written. */
export const SAVE_DELAY_MS = 750;
const SAVED_SHOWN_MS = 2000;

export type AutoSaveStatus = "idle" | "saving" | "saved" | "error";

export interface SaveQueueState<Fields> {
  status: AutoSaveStatus;
  /** By assessment ID, every field of an edit that was refused and still isn't saved. */
  refused: Record<string, Fields>;
}

interface UnsavedEdit<Fields> {
  /** Everything edited since the last save that went through, the newest value of each field. */
  fields: Fields;
  write: (fields: Fields) => Promise<void>;
  /** Goes up with each edit, so a save that settles late can tell it isn't the newest. */
  version: number;
  timer: ReturnType<typeof setTimeout> | null;
  isSaving: boolean;
  wasRefused: boolean;
}

export interface SaveQueue<Fields> {
  add: (id: string, fields: Fields, write: (fields: Fields) => Promise<void>) => void;
  /** Writes what is still waiting for its delay now. */
  flush: () => void;
  /** Writes every refused edit again, with its newest values. */
  retry: () => void;
  /** Forgets the edits of assessments that are gone: no save of them can work. */
  keepOnly: (ids: ReadonlySet<string>) => void;
}

/**
 * Debounced saves, one unsaved edit per assessment. An edit leaves only when a save with its newest
 * values goes through, so a refused one can't be hidden by another assessment's save, and trying
 * again never writes an older value.
 */
export function createSaveQueue<Fields extends object>(
  onChange: (state: SaveQueueState<Fields>) => void,
): SaveQueue<Fields> {
  const edits = new Map<string, UnsavedEdit<Fields>>();
  let status: AutoSaveStatus = "idle";
  let savedTimer: ReturnType<typeof setTimeout> | null = null;

  const publish = (next: AutoSaveStatus) => {
    status = next;
    const refused: Record<string, Fields> = {};
    for (const [id, edit] of edits) if (edit.wasRefused) refused[id] = edit.fields;
    onChange({ status, refused });
  };

  const clearSavedTimer = () => {
    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = null;
  };

  /** The status once a save has settled or an edit is gone; `whenDone` when nothing is left. */
  const settledStatus = (whenDone: AutoSaveStatus): AutoSaveStatus => {
    const left = Array.from(edits.values());
    if (left.some((edit) => edit.isSaving)) return "saving";
    if (left.some((edit) => edit.wasRefused)) return "error";
    return left.length === 0 || status === "error" ? whenDone : status;
  };

  const save = async (id: string, edit: UnsavedEdit<Fields>) => {
    if (edit.timer) clearTimeout(edit.timer);
    clearSavedTimer();
    edit.timer = null;
    edit.isSaving = true;
    const { version } = edit;
    publish("saving");

    let isSaved = true;
    try {
      await edit.write(edit.fields);
    } catch (error) {
      console.error("Auto-save error:", error);
      isSaved = false;
    }

    // A newer edit carries these fields too, so its own save decides. One that is gone needs none.
    if (edits.get(id) !== edit || edit.version !== version) return;
    edit.isSaving = false;
    if (isSaved) edits.delete(id);
    else edit.wasRefused = true;
    publish(settledStatus("saved"));
    if (status === "saved") savedTimer = setTimeout(() => publish("idle"), SAVED_SHOWN_MS);
  };

  return {
    add: (id, fields, write) => {
      const last = edits.get(id);
      if (!last && Object.keys(fields).length === 0) return;
      clearSavedTimer();
      if (last?.timer) clearTimeout(last.timer);
      const edit: UnsavedEdit<Fields> = last ?? {
        fields,
        write,
        version: 0,
        timer: null,
        isSaving: false,
        wasRefused: false,
      };
      edit.fields = { ...edit.fields, ...fields };
      edit.write = write;
      edit.version += 1;
      // Only a write carrying this version counts as saving
      edit.isSaving = false;
      edit.timer = setTimeout(() => void save(id, edit), SAVE_DELAY_MS);
      edits.set(id, edit);
      if (edit.wasRefused) publish(status);
    },
    flush: () => {
      for (const [id, edit] of Array.from(edits)) if (edit.timer) void save(id, edit);
    },
    retry: () => {
      for (const [id, edit] of Array.from(edits)) {
        if (edit.wasRefused && !edit.isSaving) void save(id, edit);
      }
    },
    keepOnly: (ids) => {
      const gone = Array.from(edits).filter(([id]) => !ids.has(id));
      if (gone.length === 0) return;
      for (const [id, edit] of gone) {
        if (edit.timer) clearTimeout(edit.timer);
        edits.delete(id);
      }
      publish(settledStatus("idle"));
    },
  };
}
