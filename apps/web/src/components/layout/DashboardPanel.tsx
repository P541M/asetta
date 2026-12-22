import { useEffect, useRef, type ReactNode } from "react";
import LoadingSpinner from "../ui/LoadingSpinner";

/**
 * The dashboard's panel. It keeps the height of what it shows in `--panel-height`, which
 * PanelHold takes, so a wait leaves it the size it was.
 */
const DashboardPanel = ({ children }: { children: ReactNode }) => {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    // Set on the element, not in state: nothing has to render again for it
    const observer = new ResizeObserver(() =>
      panel.style.setProperty("--panel-height", `${panel.offsetHeight}px`),
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={panelRef} className="panel bg-card shadow-soft">
      {children}
    </div>
  );
};

/** Holds the panel open while something in it loads: as tall as it was, or as the window at first. */
export const PanelHold = ({ children }: { children: ReactNode }) => (
  <div className="min-h-[var(--panel-height,calc(100dvh-2rem))]">{children}</div>
);

/** What the panel shows until the semester's data is in: nothing at first, then the spinner. */
export const PanelLoading = () => (
  <PanelHold>
    <div className="show-after-200 flex justify-center py-16">
      <LoadingSpinner />
    </div>
  </PanelHold>
);

export default DashboardPanel;
