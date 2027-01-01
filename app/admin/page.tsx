import type { Metadata } from "next";
import { cookies } from "next/headers";
import AdminDashboard from "@/components/AdminDashboard";
import AdminGateLogin from "@/components/AdminGateLogin";
import { ADMIN_SESSION_COOKIE_NAME } from "@/lib/adminAuth";
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/cms";
import {
  getAdminBySessionToken,
  getSiteContent,
  listAdminAccounts,
  listCoordinators,
  type PublicAdmin,
} from "@/lib/db";
import "./admin.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Coordinator Studio — SPARKVERSE",
  description: "Protected Sparkverse coordinator & admin content management studio.",
};

export default async function AdminPage() {
  let admin: PublicAdmin | null = null;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
    admin = getAdminBySessionToken(token);
  } catch (err) {
    console.error("AdminPage auth check fallback:", err);
  }

  if (!admin) {
    return <AdminGateLogin />;
  }

  let content: SiteContent = DEFAULT_SITE_CONTENT;
  let coordinators: ReturnType<typeof listCoordinators> = [];
  let accounts: PublicAdmin[] = [];
  try {
    content = getSiteContent();
    coordinators = listCoordinators();
    if (admin.assignedTrackId === "all") {
      accounts = listAdminAccounts();
    }
  } catch (err) {
    console.error("AdminPage data fallback:", err);
  }

  return (
    <AdminDashboard
      admin={admin}
      initialContent={content}
      initialCoordinators={coordinators}
      initialAccounts={accounts}
    />
  );
}
