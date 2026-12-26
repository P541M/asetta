import { useEffect, useState } from "react";

const ANNOUNCE_DELAY_MS = 1000;

/**
 * Status-region text for try-marks mode: announces entering and leaving at once, and reads the
 * updated figures once typing pauses so a screen reader isn't flooded on every keystroke.
 */
export function useTrialAnnouncement(isTrying: boolean, figures: string): string {
  const [wasTrying, setWasTrying] = useState(isTrying);
  const [announcement, setAnnouncement] = useState("");

  if (wasTrying !== isTrying) {
    setWasTrying(isTrying);
    setAnnouncement(
      isTrying
        ? "Trying marks. Nothing you try is saved."
        : "Stopped trying marks. The figures show your saved marks.",
    );
  }

  useEffect(() => {
    if (!isTrying) return;
    const timer = setTimeout(() => setAnnouncement(figures), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isTrying, figures]);

  return announcement;
}
