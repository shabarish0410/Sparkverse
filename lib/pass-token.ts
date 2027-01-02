import crypto from "node:crypto";

export interface SignedMemberPass {
  t: "member";
  mid: string;
  fn: string;
  em: string;
  mb: string;
  dp: string;
  yr: string;
  sid: string;
  cl?: string;
}

export interface SignedTaskPass {
  t: "task";
  rid: string;
  mid?: string;
  tid: string;
  tt: string;
  pt: "individual" | "team";
  ts: number;
  tn?: string;
  tm?: string;
  fn: string;
  em: string;
  mb: string;
  dp: string;
  yr: string;
  sid: string;
  cl?: string;
}

export interface SignedCoordPass {
  t: "coord";
  aid: string;
  fn: string;
  rl: string;
  em: string;
  sc: string;
}

export type SignedPassPayload = SignedMemberPass | SignedTaskPass | SignedCoordPass;

function getPassSigningKey(): Buffer {
  const secret =
    process.env.SPARKVERSE_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.VERCEL_PROJECT_ID ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.SPARKVERSE_ADMIN_PASSWORD ||
    "sparkverse-local-session-v1";
  return crypto.createHash("sha256").update(`sv-pass|${secret}`).digest();
}

export function signPassToken(payload: SignedPassPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getPassSigningKey())
    .update(body)
    .digest("base64url")
    .slice(0, 22);
  return `svp1.${body}.${sig}`;
}

export function verifyPassToken(token: string | null | undefined): SignedPassPayload | null {
  if (!token || !token.startsWith("svp1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;
  const expected = crypto
    .createHmac("sha256", getPassSigningKey())
    .update(body)
    .digest("base64url")
    .slice(0, 22);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SignedPassPayload;
    if (parsed.t !== "member" && parsed.t !== "task" && parsed.t !== "coord") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildMemberPassToken(user: {
  memberId: string;
  fullName: string;
  email: string;
  mobileNumber?: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  collegeName?: string;
}): string {
  return signPassToken({
    t: "member",
    mid: user.memberId,
    fn: user.fullName,
    em: user.email,
    mb: user.mobileNumber || "",
    dp: user.department,
    yr: user.yearOfStudy,
    sid: user.studentId,
    ...(user.collegeName ? { cl: user.collegeName } : {}),
  });
}

export function buildTaskPassToken(reg: {
  registrationId: string;
  memberId?: string;
  trackId: string;
  trackTitle: string;
  participationType: string;
  teamSize?: number;
  teamName?: string | null;
  teamMembers?: string | null;
  fullName: string;
  email: string;
  mobileNumber?: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  collegeName?: string;
}): string {
  return signPassToken({
    t: "task",
    rid: reg.registrationId,
    ...(reg.memberId ? { mid: reg.memberId } : {}),
    tid: reg.trackId,
    tt: reg.trackTitle,
    pt: reg.participationType === "team" ? "team" : "individual",
    ts: reg.participationType === "team" ? Math.max(2, Number(reg.teamSize) || 2) : 1,
    ...(reg.teamName ? { tn: reg.teamName } : {}),
    ...(reg.teamMembers ? { tm: reg.teamMembers } : {}),
    fn: reg.fullName,
    em: reg.email,
    mb: reg.mobileNumber || "",
    dp: reg.department,
    yr: reg.yearOfStudy,
    sid: reg.studentId,
    ...(reg.collegeName ? { cl: reg.collegeName } : {}),
  });
}

export function buildCoordPassToken(admin: {
  adminId: string;
  name: string;
  role: string;
  email: string;
  assignedTrackId?: string;
}): string {
  return signPassToken({
    t: "coord",
    aid: admin.adminId,
    fn: admin.name,
    rl: admin.role,
    em: admin.email,
    sc: admin.assignedTrackId || "all",
  });
}
