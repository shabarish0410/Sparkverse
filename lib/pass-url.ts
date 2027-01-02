export const DEFAULT_PUBLIC_ORIGIN = "https://sparkversee.vercel.app";

/**
 * Returns the public HTTPS origin used inside scannable QR codes.
 * Never returns localhost/127.0.0.1 so scanning a QR with Google Lens
 * or any mobile camera opens the live deployed pass page.
 */
export function getPublicPassOrigin(): string {
  const envOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envOrigin) {
    return envOrigin.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const { origin, hostname } = window.location;
    if (
      hostname &&
      hostname !== "localhost" &&
      hostname !== "127.0.0.1" &&
      hostname !== "0.0.0.0" &&
      !hostname.endsWith(".local")
    ) {
      return origin.replace(/\/+$/, "");
    }
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

export function buildPassHref(code: string, passToken?: string | null): string {
  const base = `/pass/${encodeURIComponent(code.trim())}`;
  return passToken ? `${base}?d=${encodeURIComponent(passToken)}` : base;
}

export function buildPublicPassUrl(code: string, passToken?: string | null): string {
  return `${getPublicPassOrigin()}${buildPassHref(code, passToken)}`;
}

/**
 * Compact coordinator-only Event / Track QR payload.
 * Scanning with Google Lens shows only an opaque verification code — never
 * exposing event pass details publicly. Only the assigned Track Coordinator
 * (or Chief Admin) inside the Coordinator Portal can decode & verify it.
 */
export function buildEventQrPayload(reg: {
  registrationId: string;
  trackId: string;
  memberId?: string | null;
}): string {
  const tid = reg.trackId.trim().toLowerCase();
  const rid = reg.registrationId.trim().toUpperCase();
  const mid = reg.memberId ? reg.memberId.trim().toUpperCase() : "";
  return `SVEVT:${tid}:${rid}${mid ? `:${mid}` : ""}`;
}
