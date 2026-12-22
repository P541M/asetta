import { useEffect, useRef } from "react";

/**
 * Closes what is open when Back or Forward moves the page under it. A tab's panel stays mounted
 * while hidden, so a dialog left open there would keep the page from scrolling on the next tab.
 */
export function useCloseOnBack(onClose: () => void, isOpen = true) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    const handlePopState = () => close.current();
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isOpen]);
}
