import type { Metadata } from "next";
import TrackRegistrationClient from "@/components/TrackRegistrationClient";
import { DEFAULT_SITE_CONTENT } from "@/lib/cms";
import { getSiteContent } from "@/lib/db";
import "./register.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Track Registration — SPARKVERSE",
  description: "Register for your selected SPARKVERSE track by Spark Innovation Centre.",
};

export default function RegisterPage() {
  let content = DEFAULT_SITE_CONTENT;
  try {
    content = getSiteContent();
  } catch (err) {
    console.error("RegisterPage getSiteContent fallback:", err);
  }
  return (
    <TrackRegistrationClient
      registrationContent={content.registration}
      tracksContent={content.tracks}
    />
  );
}
