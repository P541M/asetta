import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { requestCalendarLink, type CalendarLinkMethod } from "../lib/calendarLinkClient";

export type CalendarLinkLoadState = "loading" | "failed" | "ready";
export type CalendarLinkAction = "turnOn" | "replace" | "turnOff";

/**
 * Loads and manages the signed-in student's private calendar link. A failed action keeps the
 * currently shown link so the student doesn't lose sight of it.
 */
export function useCalendarLink(user: User | null) {
  const [status, setStatus] = useState<CalendarLinkLoadState>("loading");
  const [url, setUrl] = useState<string | null>(null);
  const [pending, setPending] = useState<CalendarLinkAction | null>(null);
  const [actionFailed, setActionFailed] = useState<CalendarLinkAction | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const mountedRef = useRef(true);
  const pendingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void requestCalendarLink(user, "GET").then((result) => {
      if (cancelled) return;
      if (result === "failed") {
        setStatus("failed");
        return;
      }
      setUrl(result.url);
      setStatus("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [user, loadKey]);

  const reload = useCallback(() => {
    setStatus("loading");
    setActionFailed(null);
    setLoadKey((count) => count + 1);
  }, []);

  const runAction = useCallback(
    async (action: CalendarLinkAction, method: CalendarLinkMethod): Promise<boolean> => {
      if (!user || pendingRef.current) return false;
      pendingRef.current = true;
      setPending(action);
      setActionFailed(null);

      const result = await requestCalendarLink(user, method);
      if (!mountedRef.current) return false;

      pendingRef.current = false;
      setPending(null);
      if (result === "failed") {
        setActionFailed(action);
        return false;
      }
      setUrl(result.url);
      return true;
    },
    [user],
  );

  const turnOn = useCallback(() => runAction("turnOn", "POST"), [runAction]);
  const replace = useCallback(() => runAction("replace", "PUT"), [runAction]);
  const turnOff = useCallback(() => runAction("turnOff", "DELETE"), [runAction]);

  return {
    status: user ? status : "failed",
    url,
    pending,
    actionFailed,
    reload,
    turnOn,
    replace,
    turnOff,
  };
}
