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
import { buildCoordPassToken } from "@/lib/pass-token";
import "./admin.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Coordinator Studio — SPARKVERSE",
  description: "Protected Sparkverse coordinator & admin content management studio.",
};

export default async function AdminPage() {
  let admin: (PublicAdmin & { passToken?: string }) | null = null;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
    const found = getAdminBySessionToken(token);
    admin = found ? { ...found, passToken: buildCoordPassToken(found) } : null;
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
      isEphemeralStorage={Boolean(
        process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME,
      )}
    />
  );
}
