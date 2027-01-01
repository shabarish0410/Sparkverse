import HomeClient from "@/components/HomeClient";
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/cms";
import { getSiteContent } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function HomePage() {
  let content: SiteContent = DEFAULT_SITE_CONTENT;
  try {
    content = getSiteContent();
  } catch (err) {
    console.error("HomePage getSiteContent fallback:", err);
  }
  return <HomeClient initialContent={content} />;
}
