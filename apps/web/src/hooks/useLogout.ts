import { useCallback, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { hasUnsavedChanges } from "./pendingWrites";
import { flushNotes, hasRefusedNotes } from "./useNoteSave";

/**
 * Asks before logging out when this browser still holds changes that haven't reached the server
 * (including changes waiting in another tab), or a note the server refused. Any error while checking
 * falls through to logging out, so the button always works.
 */
export function useLogout() {
  const { logout } = useAuth();
  const [isAsking, setIsAsking] = useState(false);

  const requestLogout = useCallback(async () => {
    // The last words typed in an open note, or they would be written after the session ends
    flushNotes();
    let unsaved = false;
    try {
      unsaved = await hasUnsavedChanges();
    } catch {
      unsaved = false;
    }
    // Asked after the wait, since a refusal can arrive during it
    if (unsaved || hasRefusedNotes()) {
      setIsAsking(true);
      return;
    }
    await logout();
  }, [logout]);

  const cancel = useCallback(() => {
    setIsAsking(false);
  }, []);

  const confirm = useCallback(async () => {
    setIsAsking(false);
    await logout();
  }, [logout]);

  return { requestLogout, isAsking, cancel, confirm };
}
