import { useAuth } from "../contexts/AuthContext";
import { browserTimeZone, sameClock } from "../utils/timeZone";

/** The school's zone when this device's clock differs from it, else null. */
export function useSchoolZoneElsewhere(): string | null {
  const { schoolTimeZone } = useAuth();
  const device = browserTimeZone();
  return schoolTimeZone && device && !sameClock(schoolTimeZone, device) ? schoolTimeZone : null;
}
