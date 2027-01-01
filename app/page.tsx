import { cookies } from "next/headers";
import HomeClient from "@/components/HomeClient";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/cms";
import { getSiteContent, getUserBySessionToken, type PublicUser } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let content: SiteContent = DEFAULT_SITE_CONTENT;
  let initialUser: PublicUser | null = null;
  try {
    content = getSiteContent();
  } catch (err) {
    console.error("HomePage getSiteContent fallback:", err);
  }
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    initialUser = getUserBySessionToken(token);
  } catch (err) {
    console.error("HomePage auth lookup fallback:", err);
  }
  return <HomeClient initialContent={content} initialUser={initialUser} />;
}
