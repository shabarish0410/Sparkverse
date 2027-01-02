import { cookies } from "next/headers";
import type { Metadata } from "next";
import TrackRegistrationClient from "@/components/TrackRegistrationClient";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { DEFAULT_SITE_CONTENT } from "@/lib/cms";
import { getSiteContent, getUserBySessionToken, type PublicUser } from "@/lib/db";
import { buildMemberPassToken } from "@/lib/pass-token";
import "./register.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Track Registration — SPARKVERSE",
  description: "Register for your selected SPARKVERSE track by Spark Innovation Centre.",
};

export default async function RegisterPage() {
  let content = DEFAULT_SITE_CONTENT;
  let initialUser: (PublicUser & { passToken?: string }) | null = null;
  try {
    content = await getSiteContent();
  } catch (err) {
    console.error("RegisterPage getSiteContent fallback:", err);
  }
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const found = await getUserBySessionToken(token);
    initialUser = found ? { ...found, passToken: buildMemberPassToken(found) } : null;
  } catch (err) {
    console.error("RegisterPage auth lookup fallback:", err);
  }
  return (
    <TrackRegistrationClient
      registrationContent={content.registration}
      tracksContent={content.tracks}
      initialUser={initialUser}
    />
  );
}
