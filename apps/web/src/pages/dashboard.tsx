import { useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useRouter } from "next/router";
import { shouldRedirectToOnboarding } from "../utils/userDoc";
import LoadingScreen from "../components/ui/LoadingScreen";

const Dashboard = () => {
  const { user, loading, onboardingStatus } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // Wait for auth and the user doc (onboarding status) to load
    if (loading) return;

    if (!user) {
      router.replace({ pathname: "/login", query: { redirect: router.asPath } });
      return;
    }

    if (shouldRedirectToOnboarding(onboardingStatus)) {
      router.replace("/onboarding");
      return;
    }

    let left = false;
    const redirectToSemester = async () => {
      // No semester yet: the dashboard offers to make one
      let path = "/dashboard/overview";
      try {
        // Loaded here, not with the page: the user doc's listener has loaded Firestore by now,
        // and a signed-out visitor never needs it
        const { semesterIdToOpen } = await import("../hooks/semesterToOpen");
        const semesterId = await semesterIdToOpen(user.uid);
        if (semesterId) path = `/dashboard/${semesterId}/overview`;
      } catch (error) {
        console.error("Error finding the semester to open:", error);
      }
      // Back can leave while the lookup runs, and this would overwrite the page it went to
      if (!left) router.replace(path);
    };
    redirectToSemester();

    return () => {
      left = true;
    };
  }, [user, loading, onboardingStatus, router]);

  return <LoadingScreen />;
};

export default Dashboard;
