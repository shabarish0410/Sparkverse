import type { Metadata } from "next";
import { cookies } from "next/headers";
import AdminDashboard from "@/components/AdminDashboard";
import AdminGateLogin from "@/components/AdminGateLogin";
import { ADMIN_SESSION_COOKIE_NAME } from "@/lib/adminAuth";
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/cms";
import { getAdminBySessionToken, getSiteContent, listCoordinators, type PublicAdmin } from "@/lib/db";
import "./admin.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Coordinator Studio — SPARKVERSE",
  description: "Protected Sparkverse coordinator & admin content management studio.",
};

export default async function AdminPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  let admin: PublicAdmin | null = null;
  try {
    admin = getAdminBySessionToken(token);
  } catch (err) {
    console.error("AdminPage auth check fallback:", err);
  }

  if (!admin) {
    return <AdminGateLogin />;
  }

  let content: SiteContent = DEFAULT_SITE_CONTENT;
  let coordinators: ReturnType<typeof listCoordinators> = [];
  try {
    content = getSiteContent();
    coordinators = listCoordinators();
  } catch (err) {
    console.error("AdminPage data fallback:", err);
  }

  return (
    <AdminDashboard
      admin={admin}
      initialContent={content}
      initialCoordinators={coordinators}
    />
  );
}
