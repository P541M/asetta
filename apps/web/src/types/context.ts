import { User } from "firebase/auth";
import {
  DisplayPreferences,
  NotificationSettings,
  OnboardingStatus,
  UserDocError,
  UserProfile,
} from "@/utils/userDoc";
import { OnboardingUserData } from "./onboarding";

export interface AuthContextType {
  user: User | null;
  /** True until the session is restored and, when signed in, the user doc has loaded. */
  loading: boolean;
  /** Why the signed-in user's doc couldn't be loaded; the pages that need it show LoadErrorScreen. */
  userDocError: UserDocError | null;
  /** Null while signed out, loading, or when the user doc couldn't be loaded. */
  onboardingStatus: OnboardingStatus | null;
  profile: UserProfile;
  displayPreferences: DisplayPreferences;
  notificationSettings: NotificationSettings;
  /** The profile and notification choices onboarding starts from. */
  onboardingChoices: OnboardingUserData;
  /** The notification address confirmed through its link, or null. */
  verifiedEmail: string | null;
  /** The zone due times are read in, or null to read them on the device's clock. */
  schoolTimeZone: string | null;
  /** The zone the device left, while there is still the school's to ask about. */
  previousTimeZone: string | null;
  logout: () => Promise<void>;
}
