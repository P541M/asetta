import { useRouter } from "next/router";
import { useAuth } from "../contexts/AuthContext";
import UserSettings from "../components/settings/UserSettings";
import Head from "next/head";
import { getDashboardLayout } from "../components/layout/DashboardLayout";
import type { PageWithLayout } from "../types/page";

const SettingsPage: PageWithLayout = () => {
  const router = useRouter();
  const { user, logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  // The layout shows the page only to someone signed in
  if (!user) {
    return null;
  }

  return (
    <>
      <Head>
        <title>Settings | Asetta</title>
        <meta name="description" content="Manage your account settings and preferences" />
      </Head>
      {/* One column in the middle at every width, as settings pages are. The bottom padding leaves
          room for the save bar under the last row */}
      <div className="mx-auto max-w-2xl pb-12 lg:pt-6">
        <h1 className="mb-8 text-title text-foreground">Settings</h1>
        <UserSettings user={user} onLogout={handleLogout} />
      </div>
    </>
  );
};

SettingsPage.getLayout = getDashboardLayout;

export default SettingsPage;
