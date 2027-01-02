import { cookies } from "next/headers";
import HomeClient from "@/components/HomeClient";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/cms";
import { getSiteContent, getUserBySessionToken, type PublicUser } from "@/lib/db";
import { buildMemberPassToken } from "@/lib/pass-token";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let content: SiteContent = DEFAULT_SITE_CONTENT;
  let initialUser: (PublicUser & { passToken?: string }) | null = null;
  try {
    content = await getSiteContent();
  } catch (err) {
    console.error("HomePage getSiteContent fallback:", err);
  }
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const found = await getUserBySessionToken(token);
    initialUser = found ? { ...found, passToken: buildMemberPassToken(found) } : null;
  } catch (err) {
    console.error("HomePage auth lookup fallback:", err);
  }
  return <HomeClient initialContent={content} initialUser={initialUser} />;
}
