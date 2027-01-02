import crypto from "node:crypto";
import { Pool } from "pg";
import { mergeSiteContent, type SiteContent, type SiteSectionKey } from "@/lib/cms";
import type { NormalizedRegistration } from "./registration-validation";

const globalForPg = globalThis as unknown as {
  __sparkversePgPool?: Pool;
  __sparkversePgInit?: Promise<void>;
};

function getPool(): Pool {
  if (globalForPg.__sparkversePgPool) {
    return globalForPg.__sparkversePgPool;
  }
  const rawConnectionString =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_DB_URL;

  if (!rawConnectionString) {
    throw new Error(
      "Missing DATABASE_URL environment variable. Configure your Supabase Postgres connection string.",
    );
  }

  // Upgrade Supabase Session pooler (:5432, max 15 clients) to Transaction pooler (:6543)
  // so concurrent Vercel serverless invocations never hit EMAXCONNSESSION.
  const connectionString = rawConnectionString.replace(
    /(\.pooler\.supabase\.com):5432(\/|$)/i,
    "$1:6543$2",
  );

  const isLocal =
    connectionString.includes("localhost") || connectionString.includes("127.0.0.1");

  const pool = new Pool({
    connectionString,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
    max: 2,
    keepAlive: true,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });

  globalForPg.__sparkversePgPool = pool;
  return pool;
}

async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params?: unknown[],
): Promise<{ rows: T[]; rowCount: number | null }> {
  const pool = getPool();
  const res = await pool.query(text, params);
  return { rows: res.rows as T[], rowCount: res.rowCount };
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value ? String(value) : "";
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function generateRegistrationId(): string {
  const year = new Date().getFullYear();
  const token = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `SV-${year}-${token}`;
}

async function nextMemberId(): Promise<string> {
  const res = await query<{ member_id: string }>(
    `SELECT member_id FROM public.users WHERE member_id LIKE 'SV27%'`,
  );
  let maxNum = 0;
  for (const row of res.rows) {
    const tail = String(row.member_id ?? "").slice(4);
    const n = Number.parseInt(tail, 10);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return `SV27${String(maxNum + 1).padStart(3, "0")}`;
}

async function ensureSeeded(): Promise<void> {
  if (globalForPg.__sparkversePgInit) return globalForPg.__sparkversePgInit;
  const task = (async () => {
    try {
      const check = await query<{ admin_id: string }>(
        `SELECT admin_id FROM public.admins WHERE admin_id IN ('COORD-01', 'COORD-INNO-01')`,
      );
      const existing = new Set(check.rows.map((r) => String(r.admin_id).toUpperCase()));
      if (!existing.has("COORD-01")) {
        const defaultPw = process.env.SPARKVERSE_ADMIN_PASSWORD || "SparkAdmin@2027";
        await query(
          `INSERT INTO public.admins (admin_id, name, role, email, password_hash, assigned_track_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (admin_id) DO NOTHING`,
          ["COORD-01", "Lead Coordinator", "Chief Event Coordinator", "coordinator@sparkverse.edu", hashPassword(defaultPw), "all"],
        );
      }
      if (!existing.has("COORD-INNO-01")) {
        const innoPw = process.env.SPARKVERSE_INNO_PASSWORD || "SparkInno@2027";
        await query(
          `INSERT INTO public.admins (admin_id, name, role, email, password_hash, assigned_track_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (admin_id) DO NOTHING`,
          ["COORD-INNO-01", "Innovation Coordinator", "Innovation & Problem Solving Coordinator", "innovation.coord@sparkverse.edu", hashPassword(innoPw), "innovation"],
        );
      }
    } catch (err) {
      globalForPg.__sparkversePgInit = undefined;
      console.error("ensureSeeded warning:", err);
    }
  })();
  globalForPg.__sparkversePgInit = task;
  return task;
}

// =========================================================================
// Errors & Shared Types
// =========================================================================

export class DuplicateRegistrationError extends Error {
  field: "email" | "studentId";
  constructor(field: "email" | "studentId", message: string) {
    super(message);
    this.name = "DuplicateRegistrationError";
    this.field = field;
  }
}

export class DuplicateUserError extends Error {
  constructor(message = "An account with this email address already exists.") {
    super(message);
    this.name = "DuplicateUserError";
  }
}

export type StoredRegistrationSummary = {
  registrationId: string;
  fullName: string;
  email: string;
  collegeName: string;
  trackId: string;
  trackTitle: string;
  participationType: "individual" | "team";
  teamSize: number;
  teamName: string | null;
  submittedAt: string;
};

export type PublicUser = {
  userId: string;
  memberId: string;
  fullName: string;
  email: string;
  collegeName: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  mobileNumber: string;
  createdAt: string;
};

export type NewUserInput = {
  fullName: string;
  email: string;
  password: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  collegeName?: string;
  mobileNumber?: string;
};

function mapUserRow(row: Record<string, unknown>): PublicUser {
  return {
    userId: String(row.user_id ?? ""),
    memberId: String(row.member_id ?? ""),
    fullName: String(row.full_name ?? ""),
    email: String(row.email ?? ""),
    collegeName: String(row.college_name ?? ""),
    department: String(row.department ?? ""),
    yearOfStudy: String(row.year_of_study ?? ""),
    studentId: String(row.student_id ?? ""),
    mobileNumber: String(row.mobile_number ?? ""),
    createdAt: toIso(row.created_at),
  };
}

// =========================================================================
// Registrations (Multi-track per email / roll number allowed)
// =========================================================================

export async function createRegistration(
  data: NormalizedRegistration,
): Promise<StoredRegistrationSummary> {
  const existingEmail = await query(
    `SELECT registration_id FROM public.registrations WHERE email_key = $1 AND track_id = $2 LIMIT 1`,
    [data.emailKey, data.trackId],
  );
  if (existingEmail.rows.length > 0) {
    throw new DuplicateRegistrationError(
      "email",
      `You are already registered for ${data.trackTitle} with this email address.`,
    );
  }

  const existingStudent = await query(
    `SELECT registration_id FROM public.registrations WHERE college_key = $1 AND student_id_key = $2 AND track_id = $3 LIMIT 1`,
    [data.collegeKey, data.studentIdKey, data.trackId],
  );
  if (existingStudent.rows.length > 0) {
    throw new DuplicateRegistrationError(
      "studentId",
      `This roll number / student ID is already registered for ${data.trackTitle}.`,
    );
  }

  const submittedAt = new Date().toISOString();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const registrationId = generateRegistrationId();
    try {
      await query(
        `INSERT INTO public.registrations (
           registration_id, full_name, college_name, department, year_of_study,
           student_id, student_id_key, college_key, email, email_key, mobile_number,
           track_id, track_title, participation_type, team_size, team_name, team_members,
           previous_experience, relevant_skills, motivation, additional_info,
           accepted_terms, declaration_accurate, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
        [
          registrationId,
          data.fullName,
          data.collegeName,
          data.department,
          data.yearOfStudy,
          data.studentId,
          data.studentIdKey,
          data.collegeKey,
          data.email,
          data.emailKey,
          data.mobileNumber,
          data.trackId,
          data.trackTitle,
          data.participationType,
          data.teamSize,
          data.teamName,
          data.teamMembers,
          data.previousExperience,
          data.relevantSkills,
          data.motivation,
          data.additionalInfo,
          data.acceptedTerms ? 1 : 0,
          data.declarationAccurate ? 1 : 0,
          submittedAt,
        ],
      );

      return {
        registrationId,
        fullName: data.fullName,
        email: data.email,
        collegeName: data.collegeName,
        trackId: data.trackId,
        trackTitle: data.trackTitle,
        participationType: data.participationType,
        teamSize: data.teamSize,
        teamName: data.teamName,
        submittedAt,
      };
    } catch (err) {
      const code = (err as { code?: string }).code;
      const detail = String((err as { detail?: string; message?: string }).detail || (err as { message?: string }).message || "");
      if (code === "23505") {
        if (detail.includes("registration_id") && attempt < 4) continue;
        if (detail.includes("student_id")) {
          throw new DuplicateRegistrationError(
            "studentId",
            `This roll number / student ID is already registered for ${data.trackTitle}.`,
          );
        }
        throw new DuplicateRegistrationError(
          "email",
          `You are already registered for ${data.trackTitle} with this email address.`,
        );
      }
      throw err;
    }
  }
  throw new Error("Could not generate a unique registration ID.");
}

export async function getRegistrationStats(): Promise<{
  total: number;
  byTrack: Record<string, number>;
}> {
  const totalRes = await query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM public.registrations`,
  );
  const rowsRes = await query<{ track_id: string; count: number }>(
    `SELECT track_id, COUNT(*)::int AS count FROM public.registrations GROUP BY track_id`,
  );
  const byTrack: Record<string, number> = {};
  for (const row of rowsRes.rows) {
    byTrack[row.track_id] = Number(row.count);
  }
  return { total: Number(totalRes.rows[0]?.total ?? 0), byTrack };
}

// =========================================================================
// Student Users & Sessions
// =========================================================================

export async function createUser(input: NewUserInput): Promise<PublicUser> {
  const emailKey = input.email.toLowerCase();
  const existing = await query(
    `SELECT user_id FROM public.users WHERE email_key = $1 LIMIT 1`,
    [emailKey],
  );
  if (existing.rows.length > 0) {
    throw new DuplicateUserError();
  }

  const userId = `USR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
  const passwordHash = hashPassword(input.password);
  const createdAt = new Date().toISOString();
  const collegeName = input.collegeName ?? "";
  const mobileNumber = input.mobileNumber ?? "";

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const memberId = await nextMemberId();
    try {
      await query(
        `INSERT INTO public.users (
           user_id, member_id, full_name, email, email_key, password_hash,
           college_name, department, year_of_study, student_id, mobile_number, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          userId,
          memberId,
          input.fullName,
          input.email,
          emailKey,
          passwordHash,
          collegeName,
          input.department,
          input.yearOfStudy,
          input.studentId,
          mobileNumber,
          createdAt,
        ],
      );

      return {
        userId,
        memberId,
        fullName: input.fullName,
        email: input.email,
        collegeName,
        department: input.department,
        yearOfStudy: input.yearOfStudy,
        studentId: input.studentId,
        mobileNumber,
        createdAt,
      };
    } catch (err) {
      const code = (err as { code?: string }).code;
      const detail = String((err as { detail?: string; message?: string }).detail || (err as { message?: string }).message || "");
      if (code === "23505") {
        if (detail.includes("email_key")) throw new DuplicateUserError();
        if (detail.includes("member_id") && attempt < 5) continue;
      }
      throw err;
    }
  }
  throw new Error("Could not generate a unique Sparkverse ID.");
}

export async function verifyUserCredentials(
  identifier: string,
  password: string,
): Promise<PublicUser | null> {
  const trimmed = identifier.trim();
  const isEmail = trimmed.includes("@");
  const res = await query(
    isEmail
      ? `SELECT user_id, member_id, full_name, email, password_hash, college_name, department, year_of_study, student_id, mobile_number, created_at
         FROM public.users WHERE LOWER(email_key) = LOWER($1) OR LOWER(email) = LOWER($1) LIMIT 1`
      : `SELECT user_id, member_id, full_name, email, password_hash, college_name, department, year_of_study, student_id, mobile_number, created_at
         FROM public.users WHERE UPPER(member_id) = UPPER($1) LIMIT 1`,
    [isEmail ? trimmed.toLowerCase() : trimmed.toUpperCase()],
  );
  const row = res.rows[0];
  if (!row) return null;
  if (!verifyPassword(password, String(row.password_hash ?? ""))) return null;
  return mapUserRow(row);
}

const SESSION_DAYS = 30;
const ADMIN_SESSION_DAYS = 14;

function getSessionSigningKey(): Buffer {
  const secret =
    process.env.SPARKVERSE_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.VERCEL_PROJECT_ID ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.SPARKVERSE_ADMIN_PASSWORD ||
    "sparkverse-local-session-v1";
  return crypto.createHash("sha256").update(`sv-session|${secret}`).digest();
}

function signStatelessSession<T extends Record<string, unknown>>(payload: T): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(body)
    .digest("base64url");
  return `svs1.${body}.${sig}`;
}

function verifyStatelessSession<T extends { kind?: string; exp?: number }>(
  token: string,
  expectedKind: "admin" | "user",
): T | null {
  if (!token.startsWith("svs1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(body)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    if (parsed.kind !== expectedKind) return null;
    if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function createSession(
  userId: string,
  fallbackUser?: PublicUser,
): Promise<{ token: string; expiresAt: string }> {
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  let user: PublicUser | null = fallbackUser ?? null;
  if (!user) {
    const res = await query(
      `SELECT user_id, member_id, full_name, email, college_name, department, year_of_study, student_id, mobile_number, created_at
       FROM public.users WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    if (res.rows[0]) user = mapUserRow(res.rows[0]);
  }

  const token = user
    ? signStatelessSession({
        kind: "user",
        exp: expiresAt.getTime(),
        jti: crypto.randomBytes(12).toString("hex"),
        data: user,
      })
    : crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);

  try {
    await query(
      `INSERT INTO public.sessions (token_hash, user_id, expires_at, created_at) VALUES ($1, $2, $3, $4)`,
      [tokenHash, userId, expiresAt.toISOString(), createdAt.toISOString()],
    );
  } catch (err) {
    console.error("createSession DB write warning:", err);
  }

  return { token, expiresAt: expiresAt.toISOString() };
}

export async function getUserBySessionToken(
  token: string | null | undefined,
): Promise<PublicUser | null> {
  if (!token || token.length < 20) return null;
  try {
    const tokenHash = hashSessionToken(token);
    const res = await query(
      `SELECT u.user_id, u.member_id, u.full_name, u.email, u.college_name, u.department, u.year_of_study, u.student_id, u.mobile_number, u.created_at, s.expires_at
       FROM public.sessions s
       JOIN public.users u ON u.user_id = s.user_id
       WHERE s.token_hash = $1 LIMIT 1`,
      [tokenHash],
    );
    const row = res.rows[0];
    if (row) {
      if (new Date(toIso(row.expires_at)).getTime() <= Date.now()) {
        await query(`DELETE FROM public.sessions WHERE token_hash = $1`, [tokenHash]);
        return null;
      }
      return mapUserRow(row);
    }
  } catch {
    // fallback to signed session verification
  }

  const verified = verifyStatelessSession<{ kind?: string; exp?: number; data?: PublicUser }>(
    token,
    "user",
  );
  return verified?.data ?? null;
}

export async function deleteSession(token: string | null | undefined): Promise<void> {
  if (!token) return;
  await query(`DELETE FROM public.sessions WHERE token_hash = $1`, [hashSessionToken(token)]);
}

export async function updateUserProfile(
  userId: string,
  input: {
    fullName: string;
    email: string;
    department: string;
    yearOfStudy: string;
    studentId: string;
    mobileNumber: string;
    collegeName?: string;
    currentPassword?: string;
    newPassword?: string;
  },
  sessionUser?: PublicUser,
): Promise<PublicUser> {
  const res = await query(
    `SELECT user_id, member_id, full_name, email, password_hash, college_name, department, year_of_study, student_id, mobile_number, created_at
     FROM public.users WHERE user_id = $1 LIMIT 1`,
    [userId],
  );
  const current = res.rows[0];
  const nextEmail = input.email.trim().toLowerCase();

  if (!current) {
    if (input.newPassword && input.newPassword.length > 0) {
      throw new Error("Account not found in database.");
    }
    if (!sessionUser) throw new Error("Account not found.");
    return {
      ...sessionUser,
      fullName: input.fullName.trim(),
      email: nextEmail,
      collegeName: (input.collegeName ?? sessionUser.collegeName ?? "").trim(),
      department: input.department.trim(),
      yearOfStudy: input.yearOfStudy.trim(),
      studentId: input.studentId.trim(),
      mobileNumber: input.mobileNumber.trim(),
    };
  }

  if (nextEmail !== String(current.email).toLowerCase()) {
    const dup = await query(
      `SELECT user_id FROM public.users WHERE LOWER(email) = $1 AND user_id != $2 LIMIT 1`,
      [nextEmail, userId],
    );
    if (dup.rows.length > 0) {
      throw new DuplicateUserError("Another account already uses this email address.");
    }
  }

  let nextPasswordHash = String(current.password_hash);
  if (input.newPassword && input.newPassword.length > 0) {
    if (!input.currentPassword || !verifyPassword(input.currentPassword, nextPasswordHash)) {
      throw new Error("Current password is incorrect.");
    }
    if (input.newPassword.length < 6) {
      throw new Error("New password must be at least 6 characters.");
    }
    nextPasswordHash = hashPassword(input.newPassword);
  }

  const updatedRes = await query(
    `UPDATE public.users SET
       full_name = $1,
       email = $2,
       email_key = $3,
       password_hash = $4,
       college_name = $5,
       department = $6,
       year_of_study = $7,
       student_id = $8,
       mobile_number = $9
     WHERE user_id = $10
     RETURNING user_id, member_id, full_name, email, college_name, department, year_of_study, student_id, mobile_number, created_at`,
    [
      input.fullName.trim(),
      nextEmail,
      nextEmail,
      nextPasswordHash,
      (input.collegeName ?? String(current.college_name ?? "")).trim(),
      input.department.trim(),
      input.yearOfStudy.trim(),
      input.studentId.trim(),
      input.mobileNumber.trim(),
      userId,
    ],
  );

  return mapUserRow(updatedRes.rows[0]);
}

// =========================================================================
// Admin / Coordinator Authentication
// =========================================================================

export interface PublicAdmin {
  adminId: string;
  name: string;
  role: string;
  email: string;
  assignedTrackId: string;
  createdAt: string;
}

function mapAdminRow(row: Record<string, unknown>): PublicAdmin {
  return {
    adminId: String(row.admin_id ?? ""),
    name: String(row.name ?? ""),
    role: String(row.role ?? ""),
    email: String(row.email ?? ""),
    assignedTrackId: String(row.assigned_track_id || "all"),
    createdAt: toIso(row.created_at),
  };
}

export async function verifyAdminCredentials(
  adminId: string,
  password: string,
): Promise<PublicAdmin | null> {
  await ensureSeeded();
  const normalized = adminId.trim().toUpperCase();
  const res = await query(
    `SELECT admin_id, name, role, email, assigned_track_id, password_hash, created_at
     FROM public.admins WHERE UPPER(admin_id) = $1 OR LOWER(email) = LOWER($2) LIMIT 1`,
    [normalized, adminId.trim()],
  );
  const row = res.rows[0];
  if (!row) return null;
  if (!verifyPassword(password, String(row.password_hash ?? ""))) return null;
  return mapAdminRow(row);
}

export async function createAdminSession(
  adminId: string,
  fallbackAdmin?: PublicAdmin,
): Promise<{ token: string; expiresAt: string }> {
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000);

  let adminPayload: PublicAdmin | null = fallbackAdmin ?? null;
  if (!adminPayload) {
    const res = await query(
      `SELECT admin_id, name, role, email, assigned_track_id, created_at
       FROM public.admins WHERE UPPER(admin_id) = UPPER($1) LIMIT 1`,
      [adminId],
    );
    if (res.rows[0]) adminPayload = mapAdminRow(res.rows[0]);
  }

  const token = adminPayload
    ? signStatelessSession({
        kind: "admin",
        exp: expiresAt.getTime(),
        jti: crypto.randomBytes(12).toString("hex"),
        data: adminPayload,
      })
    : crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);

  if (adminPayload) {
    try {
      await query(
        `INSERT INTO public.admin_sessions (token_hash, admin_id, expires_at, created_at) VALUES ($1, $2, $3, $4)`,
        [tokenHash, adminPayload.adminId, expiresAt.toISOString(), createdAt.toISOString()],
      );
    } catch (err) {
      console.error("createAdminSession DB write warning:", err);
    }
  }

  return { token, expiresAt: expiresAt.toISOString() };
}

export async function getAdminBySessionToken(
  token: string | null | undefined,
): Promise<PublicAdmin | null> {
  if (!token || token.length < 20) return null;
  try {
    const tokenHash = hashSessionToken(token);
    const res = await query(
      `SELECT a.admin_id, a.name, a.role, a.email, a.assigned_track_id, a.created_at, s.expires_at
       FROM public.admin_sessions s
       JOIN public.admins a ON a.admin_id = s.admin_id
       WHERE s.token_hash = $1 LIMIT 1`,
      [tokenHash],
    );
    const row = res.rows[0];
    if (row) {
      if (new Date(toIso(row.expires_at)).getTime() <= Date.now()) {
        await query(`DELETE FROM public.admin_sessions WHERE token_hash = $1`, [tokenHash]);
        return null;
      }
      return mapAdminRow(row);
    }
  } catch {
    // fallback to signed session verification
  }

  const verified = verifyStatelessSession<{ kind?: string; exp?: number; data?: PublicAdmin }>(
    token,
    "admin",
  );
  return verified?.data ?? null;
}

export async function listAdminAccounts(): Promise<PublicAdmin[]> {
  await ensureSeeded();
  const res = await query(
    `SELECT admin_id, name, role, email, assigned_track_id, created_at
     FROM public.admins ORDER BY created_at ASC`,
  );
  return res.rows.map(mapAdminRow);
}

export async function updateAdminProfile(
  adminId: string,
  input: { name: string; role: string; email: string },
  sessionAdmin?: PublicAdmin,
): Promise<PublicAdmin> {
  const normalizedId = adminId.trim().toUpperCase();
  const nextEmail = input.email.trim().toLowerCase();

  const res = await query(
    `SELECT admin_id, name, role, email, assigned_track_id, created_at
     FROM public.admins WHERE UPPER(admin_id) = $1 LIMIT 1`,
    [normalizedId],
  );
  const existing = res.rows[0];

  if (!existing) {
    if (!sessionAdmin) throw new Error(`Coordinator ID "${normalizedId}" not found.`);
    return {
      ...sessionAdmin,
      name: input.name.trim(),
      role: input.role.trim() || sessionAdmin.role,
      email: nextEmail,
    };
  }

  if (nextEmail !== String(existing.email).toLowerCase()) {
    const dupEmail = await query(
      `SELECT admin_id FROM public.admins WHERE LOWER(email) = $1 AND UPPER(admin_id) != $2 LIMIT 1`,
      [nextEmail, normalizedId],
    );
    if (dupEmail.rows.length > 0) {
      throw new Error("Another coordinator account already uses this email address.");
    }
  }

  const updated = await query(
    `UPDATE public.admins SET name = $1, role = $2, email = $3 WHERE UPPER(admin_id) = $4
     RETURNING admin_id, name, role, email, assigned_track_id, created_at`,
    [input.name.trim(), input.role.trim() || String(existing.role), nextEmail, normalizedId],
  );
  return mapAdminRow(updated.rows[0]);
}

export async function changeAdminPassword(
  adminId: string,
  currentPassword: string,
  newPassword: string,
): Promise<PublicAdmin> {
  const res = await query(
    `SELECT admin_id, name, role, email, assigned_track_id, password_hash, created_at
     FROM public.admins WHERE UPPER(admin_id) = UPPER($1) LIMIT 1`,
    [adminId.trim()],
  );
  const row = res.rows[0];
  if (!row) throw new Error("Coordinator account not found in database.");
  if (!verifyPassword(currentPassword, String(row.password_hash ?? ""))) {
    throw new Error("Current password is incorrect.");
  }
  if (newPassword.length < 6) {
    throw new Error("New password must be at least 6 characters.");
  }

  await query(`UPDATE public.admins SET password_hash = $1 WHERE admin_id = $2`, [
    hashPassword(newPassword),
    String(row.admin_id),
  ]);
  return mapAdminRow(row);
}

async function nextCoordinatorLoginId(assignedTrackId: string): Promise<string> {
  const prefixMap: Record<string, string> = {
    innovation: "COORD-INNO-",
    entrepreneurship: "COORD-ENTR-",
    technology: "COORD-TECH-",
    pitching: "COORD-PITCH-",
    creative: "COORD-CREA-",
  };
  const prefix = prefixMap[assignedTrackId] ?? "COORD-";
  const res = await query<{ admin_id: string }>(
    `SELECT admin_id FROM public.admins WHERE UPPER(admin_id) LIKE $1`,
    [`${prefix}%`],
  );
  let maxNum = 0;
  for (const r of res.rows) {
    const tail = r.admin_id.toUpperCase().slice(prefix.length);
    const n = Number.parseInt(tail, 10);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}${String(maxNum + 1).padStart(2, "0")}`;
}

export async function createAdminAccount(input: {
  adminId?: string;
  name: string;
  role: string;
  email?: string;
  password: string;
  assignedTrackId: string;
}): Promise<PublicAdmin> {
  const track = input.assignedTrackId.trim() || "all";
  const adminId = input.adminId?.trim()
    ? input.adminId.trim().toUpperCase()
    : await nextCoordinatorLoginId(track);
  const email = (input.email?.trim() || `${adminId.toLowerCase()}@sparkverse.edu`).toLowerCase();

  const existing = await query(
    `SELECT admin_id FROM public.admins WHERE UPPER(admin_id) = $1 LIMIT 1`,
    [adminId],
  );
  if (existing.rows.length > 0) {
    throw new Error(`Coordinator ID "${adminId}" already exists.`);
  }
  const existingEmail = await query(
    `SELECT admin_id FROM public.admins WHERE LOWER(email) = $1 LIMIT 1`,
    [email],
  );
  if (existingEmail.rows.length > 0) {
    throw new Error(`A coordinator with email "${email}" already exists.`);
  }

  const createdAt = new Date().toISOString();
  await query(
    `INSERT INTO public.admins (admin_id, name, role, email, password_hash, assigned_track_id, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [adminId, input.name.trim(), input.role.trim(), email, hashPassword(input.password), track, createdAt],
  );

  return {
    adminId,
    name: input.name.trim(),
    role: input.role.trim(),
    email,
    assignedTrackId: track,
    createdAt,
  };
}

export async function updateAdminAccount(input: {
  adminId: string;
  name: string;
  role: string;
  email?: string;
  assignedTrackId: string;
  password?: string;
}): Promise<PublicAdmin> {
  const adminId = input.adminId.trim().toUpperCase();
  const res = await query(
    `SELECT admin_id, name, role, email, password_hash, assigned_track_id, created_at
     FROM public.admins WHERE UPPER(admin_id) = $1 LIMIT 1`,
    [adminId],
  );
  const existing = res.rows[0];
  if (!existing) throw new Error(`Coordinator ID "${adminId}" not found.`);

  const nextTrack = adminId === "COORD-01" ? "all" : input.assignedTrackId.trim() || "all";
  const nextEmail = (input.email?.trim() || String(existing.email)).toLowerCase();
  if (nextEmail !== String(existing.email).toLowerCase()) {
    const dupEmail = await query(
      `SELECT admin_id FROM public.admins WHERE LOWER(email) = $1 AND UPPER(admin_id) != $2 LIMIT 1`,
      [nextEmail, adminId],
    );
    if (dupEmail.rows.length > 0) {
      throw new Error(`Another coordinator already uses email "${nextEmail}".`);
    }
  }
  const nextPasswordHash =
    input.password && input.password.trim().length > 0
      ? hashPassword(input.password)
      : String(existing.password_hash);

  const updated = await query(
    `UPDATE public.admins
     SET name = $1, role = $2, email = $3, assigned_track_id = $4, password_hash = $5
     WHERE UPPER(admin_id) = $6
     RETURNING admin_id, name, role, email, assigned_track_id, created_at`,
    [input.name.trim(), input.role.trim() || String(existing.role), nextEmail, nextTrack, nextPasswordHash, adminId],
  );
  return mapAdminRow(updated.rows[0]);
}

export async function deleteAdminAccount(adminId: string): Promise<boolean> {
  const normalized = adminId.trim().toUpperCase();
  if (normalized === "COORD-01") {
    throw new Error("Chief Admin account COORD-01 cannot be deleted.");
  }
  const res = await query(`DELETE FROM public.admins WHERE UPPER(admin_id) = $1`, [normalized]);
  return (res.rowCount ?? 0) > 0;
}

export async function deleteAdminSession(token: string | null | undefined): Promise<void> {
  if (!token) return;
  await query(`DELETE FROM public.admin_sessions WHERE token_hash = $1`, [hashSessionToken(token)]);
}

// =========================================================================
// Coordinators CRUD
// =========================================================================

export interface CoordinatorRecord {
  id: string;
  trackId: string;
  name: string;
  role: string;
  association: string;
  phone: string;
  email: string;
  photoUrl: string;
  sortOrder: number;
  updatedAt: string;
}

function mapCoordinatorRow(row: Record<string, unknown>): CoordinatorRecord {
  return {
    id: String(row.id ?? ""),
    trackId: String(row.track_id ?? "all"),
    name: String(row.name ?? ""),
    role: String(row.role ?? ""),
    association: String(row.association ?? ""),
    phone: String(row.phone ?? ""),
    email: String(row.email ?? ""),
    photoUrl: String(row.photo_url ?? ""),
    sortOrder: Number(row.sort_order ?? 0),
    updatedAt: toIso(row.updated_at),
  };
}

export async function listCoordinators(trackId?: string): Promise<CoordinatorRecord[]> {
  const res = trackId
    ? await query(
        `SELECT id, track_id, name, role, association, phone, email, photo_url, sort_order, updated_at
         FROM public.coordinators WHERE track_id = $1 OR track_id = 'all'
         ORDER BY sort_order ASC, updated_at DESC`,
        [trackId],
      )
    : await query(
        `SELECT id, track_id, name, role, association, phone, email, photo_url, sort_order, updated_at
         FROM public.coordinators
         ORDER BY track_id ASC, sort_order ASC, updated_at DESC`,
      );
  return res.rows.map(mapCoordinatorRow);
}

export async function upsertCoordinator(input: {
  id?: string;
  trackId: string;
  name: string;
  role: string;
  association: string;
  phone: string;
  email: string;
  photoUrl: string;
  sortOrder?: number;
}): Promise<CoordinatorRecord> {
  const id = input.id?.trim() || `coord_${crypto.randomBytes(6).toString("hex")}`;
  const updatedAt = new Date().toISOString();
  const sortOrder = typeof input.sortOrder === "number" ? input.sortOrder : 0;

  await query(
    `INSERT INTO public.coordinators (id, track_id, name, role, association, phone, email, photo_url, sort_order, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (id) DO UPDATE SET
       track_id = EXCLUDED.track_id,
       name = EXCLUDED.name,
       role = EXCLUDED.role,
       association = EXCLUDED.association,
       phone = EXCLUDED.phone,
       email = EXCLUDED.email,
       photo_url = EXCLUDED.photo_url,
       sort_order = EXCLUDED.sort_order,
       updated_at = EXCLUDED.updated_at`,
    [
      id,
      input.trackId.trim() || "all",
      input.name.trim(),
      input.role.trim(),
      input.association.trim(),
      input.phone.trim(),
      input.email.trim(),
      input.photoUrl.trim(),
      sortOrder,
      updatedAt,
    ],
  );

  return {
    id,
    trackId: input.trackId.trim() || "all",
    name: input.name.trim(),
    role: input.role.trim(),
    association: input.association.trim(),
    phone: input.phone.trim(),
    email: input.email.trim(),
    photoUrl: input.photoUrl.trim(),
    sortOrder,
    updatedAt,
  };
}

export async function deleteCoordinator(id: string): Promise<boolean> {
  const res = await query(`DELETE FROM public.coordinators WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

// =========================================================================
// Site CMS Content
// =========================================================================

export async function getSiteContent(): Promise<SiteContent> {
  const res = await query<{ section_key: string; data_json: unknown }>(
    `SELECT section_key, data_json FROM public.site_content`,
  );
  const partial: Partial<Record<SiteSectionKey, unknown>> = {};
  for (const row of res.rows) {
    if (typeof row.data_json === "string") {
      try {
        partial[row.section_key as SiteSectionKey] = JSON.parse(row.data_json);
      } catch {
        // ignore malformed JSON
      }
    } else if (row.data_json && typeof row.data_json === "object") {
      partial[row.section_key as SiteSectionKey] = row.data_json;
    }
  }
  return mergeSiteContent(partial);
}

export async function saveSiteContentSection(
  sectionKey: SiteSectionKey,
  data: unknown,
): Promise<SiteContent> {
  const updatedAt = new Date().toISOString();
  await query(
    `INSERT INTO public.site_content (section_key, data_json, updated_at)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (section_key) DO UPDATE SET
       data_json = EXCLUDED.data_json,
       updated_at = EXCLUDED.updated_at`,
    [sectionKey, JSON.stringify(data), updatedAt],
  );
  return getSiteContent();
}

// =========================================================================
// Image Uploads
// =========================================================================

export interface UploadRecord {
  id: string;
  filename: string;
  mimeType: string;
  data: Uint8Array;
  sizeBytes: number;
  createdAt: string;
}

export async function saveUpload(input: {
  filename: string;
  mimeType: string;
  data: Uint8Array;
}): Promise<{ id: string; url: string; sizeBytes: number }> {
  const id = `upl_${crypto.randomBytes(8).toString("hex")}`;
  const createdAt = new Date().toISOString();
  const buf = Buffer.from(input.data);

  await query(
    `INSERT INTO public.uploads (id, filename, mime_type, data, size_bytes, created_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, input.filename, input.mimeType, buf, buf.byteLength, createdAt],
  );

  return {
    id,
    url: `/api/uploads/${id}`,
    sizeBytes: buf.byteLength,
  };
}

export async function getUploadById(id: string): Promise<UploadRecord | null> {
  const res = await query(
    `SELECT id, filename, mime_type, data, size_bytes, created_at FROM public.uploads WHERE id = $1 LIMIT 1`,
    [id],
  );
  const row = res.rows[0];
  if (!row) return null;
  const raw = row.data;
  const data = raw instanceof Uint8Array ? raw : Buffer.from(raw as ArrayBuffer);
  return {
    id: String(row.id),
    filename: String(row.filename),
    mimeType: String(row.mime_type),
    data,
    sizeBytes: Number(row.size_bytes ?? data.byteLength),
    createdAt: toIso(row.created_at),
  };
}

// =========================================================================
// QR Attendance & Participant Lookup
// =========================================================================

export interface AttendanceRecord {
  id: string;
  participantKey: string;
  memberId: string;
  registrationId: string;
  fullName: string;
  trackId: string;
  checkedInBy: string;
  checkedInAt: string;
}

export interface RegistrationSummary {
  registrationId: string;
  fullName: string;
  collegeName: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  email: string;
  mobileNumber: string;
  trackId: string;
  trackTitle: string;
  participationType: string;
  teamSize: number;
  teamName: string | null;
  teamMembers: string | null;
  relevantSkills: string;
  motivation: string;
  submittedAt: string;
}

function mapRegistrationSummary(row: Record<string, unknown>): RegistrationSummary {
  return {
    registrationId: String(row.registration_id ?? ""),
    fullName: String(row.full_name ?? ""),
    collegeName: String(row.college_name ?? ""),
    department: String(row.department ?? ""),
    yearOfStudy: String(row.year_of_study ?? ""),
    studentId: String(row.student_id ?? ""),
    email: String(row.email ?? ""),
    mobileNumber: String(row.mobile_number ?? ""),
    trackId: String(row.track_id ?? ""),
    trackTitle: String(row.track_title ?? ""),
    participationType: String(row.participation_type ?? "individual"),
    teamSize: Number(row.team_size ?? 1) || 1,
    teamName: row.team_name ? String(row.team_name) : null,
    teamMembers: row.team_members ? String(row.team_members) : null,
    relevantSkills: String(row.relevant_skills ?? ""),
    motivation: String(row.motivation ?? ""),
    submittedAt: toIso(row.created_at),
  };
}

function mapAttendanceRow(row: Record<string, unknown>): AttendanceRecord {
  return {
    id: String(row.id ?? ""),
    participantKey: String(row.participant_key ?? ""),
    memberId: String(row.member_id ?? ""),
    registrationId: String(row.registration_id ?? ""),
    fullName: String(row.full_name ?? ""),
    trackId: String(row.track_id ?? ""),
    checkedInBy: String(row.checked_in_by ?? ""),
    checkedInAt: toIso(row.checked_in_at),
  };
}

export async function getRegistrationsByStudent(
  email: string,
  studentId: string,
): Promise<RegistrationSummary[]> {
  const res = await query(
    `SELECT * FROM public.registrations
     WHERE LOWER(email) = LOWER($1) OR ($2 <> '' AND UPPER(student_id) = UPPER($2))
     ORDER BY created_at DESC`,
    [email.trim(), studentId.trim()],
  );
  return res.rows.map(mapRegistrationSummary);
}

export async function listAllRegistrations(trackFilter?: string): Promise<RegistrationSummary[]> {
  const scopedTrack = trackFilter && trackFilter !== "all" ? trackFilter.trim() : "";
  const res = scopedTrack
    ? await query(
        `SELECT * FROM public.registrations WHERE track_id = $1 ORDER BY created_at DESC`,
        [scopedTrack],
      )
    : await query(`SELECT * FROM public.registrations ORDER BY created_at DESC`);
  return res.rows.map(mapRegistrationSummary);
}

export interface ParticipantLookupResult {
  found: boolean;
  participantKey: string;
  memberId: string;
  registrationId: string;
  isEventQr?: boolean;
  eventTrackId?: string;
  user: PublicUser | null;
  registrations: RegistrationSummary[];
  attendance: AttendanceRecord | null;
}

export async function lookupParticipantForAttendance(
  rawCode: string,
): Promise<ParticipantLookupResult> {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return {
      found: false,
      participantKey: "",
      memberId: "",
      registrationId: "",
      user: null,
      registrations: [],
      attendance: null,
    };
  }

  let lookupToken = trimmed;
  let isEventQr = false;
  let eventTrackId = "";

  // New compact coordinator-only Event QR format: SVEVT:<trackId>:<registrationId>[:<memberId>]
  const evtMatch = trimmed.match(/^SVEVT:([^:]+):([^:]+)(?::([^:]+))?$/i);
  if (evtMatch) {
    isEventQr = true;
    eventTrackId = evtMatch[1].trim().toLowerCase();
    lookupToken = evtMatch[2].trim();
  } else {
    const passUrlMatch = trimmed.match(/\/pass\/([^/?#]+)/i);
    if (passUrlMatch) {
      lookupToken = decodeURIComponent(passUrlMatch[1]).trim();
    } else if (trimmed.toUpperCase().startsWith("SPARKVERSE:STUDENT:")) {
      lookupToken = trimmed.slice("SPARKVERSE:STUDENT:".length).trim();
    } else if (trimmed.toUpperCase().startsWith("SPARKVERSE:REG:")) {
      isEventQr = true;
      lookupToken = trimmed.slice("SPARKVERSE:REG:".length).trim();
    } else if (trimmed.toUpperCase().startsWith("SPARKVERSE:COORD:")) {
      lookupToken = trimmed.slice("SPARKVERSE:COORD:".length).trim();
    } else if (/^SV-\d{4}-/i.test(trimmed)) {
      isEventQr = true;
    }
  }

  const userRes = await query(
    `SELECT user_id, member_id, full_name, email, college_name, department, year_of_study, student_id, mobile_number, created_at
     FROM public.users
     WHERE UPPER(member_id) = UPPER($1) OR LOWER(email) = LOWER($1) OR UPPER(student_id) = UPPER($1)
     LIMIT 1`,
    [lookupToken],
  );
  let user: PublicUser | null = userRes.rows[0] ? mapUserRow(userRes.rows[0]) : null;

  const regRes = await query(
    `SELECT * FROM public.registrations
     WHERE UPPER(registration_id) = UPPER($1) OR LOWER(email) = LOWER($1) OR UPPER(student_id) = UPPER($1)
     ORDER BY created_at DESC`,
    [lookupToken],
  );
  let registrations = regRes.rows.map(mapRegistrationSummary);

  if (!user && registrations.length > 0) {
    const byEmail = await query(
      `SELECT user_id, member_id, full_name, email, college_name, department, year_of_study, student_id, mobile_number, created_at
       FROM public.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [registrations[0].email],
    );
    if (byEmail.rows[0]) user = mapUserRow(byEmail.rows[0]);
  }

  if (user && registrations.length === 0) {
    const byUserEmail = await query(
      `SELECT * FROM public.registrations WHERE LOWER(email) = LOWER($1) ORDER BY created_at DESC`,
      [user.email],
    );
    registrations = byUserEmail.rows.map(mapRegistrationSummary);
  }

  if (!user && registrations.length === 0) {
    return {
      found: false,
      participantKey: "",
      memberId: "",
      registrationId: "",
      user: null,
      registrations: [],
      attendance: null,
    };
  }

  const memberId = user?.memberId || "";
  const registrationId = registrations[0]?.registrationId || "";
  // For an Event QR, track attendance by registrationId when specific to a track event
  const participantKey = isEventQr && registrationId ? registrationId : memberId || registrationId;
  const resolvedTrackId = eventTrackId || (isEventQr ? registrations[0]?.trackId || "" : "");

  const attRes = await query(
    `SELECT * FROM public.attendance
     WHERE UPPER(participant_key) = UPPER($1)
        OR ($2 <> '' AND UPPER(registration_id) = UPPER($2))
        OR ($3 = false AND $4 <> '' AND UPPER(member_id) = UPPER($4))
     LIMIT 1`,
    [participantKey, registrationId, isEventQr, memberId],
  );

  return {
    found: true,
    participantKey,
    memberId,
    registrationId,
    isEventQr,
    eventTrackId: resolvedTrackId || undefined,
    user,
    registrations,
    attendance: attRes.rows[0] ? mapAttendanceRow(attRes.rows[0]) : null,
  };
}

export async function markParticipantAttendance(input: {
  participantKey: string;
  memberId: string;
  registrationId: string;
  fullName: string;
  trackId: string;
  checkedInBy: string;
}): Promise<AttendanceRecord> {
  const id = `att_${crypto.randomBytes(6).toString("hex")}`;
  const checkedInAt = new Date().toISOString();

  const res = await query(
    `INSERT INTO public.attendance (id, participant_key, member_id, registration_id, full_name, track_id, checked_in_by, checked_in_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (participant_key) DO UPDATE SET
       member_id = EXCLUDED.member_id,
       registration_id = EXCLUDED.registration_id,
       full_name = EXCLUDED.full_name,
       track_id = EXCLUDED.track_id,
       checked_in_by = EXCLUDED.checked_in_by,
       checked_in_at = EXCLUDED.checked_in_at
     RETURNING *`,
    [
      id,
      input.participantKey.trim(),
      input.memberId.trim(),
      input.registrationId.trim(),
      input.fullName.trim(),
      input.trackId.trim() || "general",
      input.checkedInBy.trim(),
      checkedInAt,
    ],
  );
  return mapAttendanceRow(res.rows[0]);
}

export async function unmarkParticipantAttendance(participantKey: string): Promise<boolean> {
  const res = await query(
    `DELETE FROM public.attendance WHERE UPPER(participant_key) = UPPER($1)`,
    [participantKey.trim()],
  );
  return (res.rowCount ?? 0) > 0;
}

export interface RosterEntry {
  participantKey: string;
  memberId: string;
  registrationId: string;
  fullName: string;
  email: string;
  collegeName: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  mobileNumber: string;
  trackTitle: string;
  checkedInAt: string | null;
  checkedInBy: string | null;
}

export async function listAttendanceRoster(trackFilter?: string): Promise<RosterEntry[]> {
  const scopedTrack = trackFilter && trackFilter !== "all" ? trackFilter.trim() : "";

  const [usersRes, regRes, attRes] = await Promise.all([
    query(
      `SELECT member_id, full_name, email, college_name, department, year_of_study, student_id, mobile_number
       FROM public.users ORDER BY member_id ASC`,
    ),
    scopedTrack
      ? query(`SELECT * FROM public.registrations WHERE track_id = $1 ORDER BY created_at DESC`, [scopedTrack])
      : query(`SELECT * FROM public.registrations ORDER BY created_at DESC`),
    query(`SELECT * FROM public.attendance`),
  ]);

  const attByKey = new Map<string, AttendanceRecord>();
  for (const row of attRes.rows) {
    const rec = mapAttendanceRow(row);
    attByKey.set(rec.participantKey.toUpperCase(), rec);
    if (rec.memberId) attByKey.set(rec.memberId.toUpperCase(), rec);
    if (rec.registrationId) attByKey.set(rec.registrationId.toUpperCase(), rec);
  }

  const regsByEmail = new Map<string, RegistrationSummary[]>();
  for (const row of regRes.rows) {
    const reg = mapRegistrationSummary(row);
    const key = reg.email.toLowerCase();
    const arr = regsByEmail.get(key) ?? [];
    arr.push(reg);
    regsByEmail.set(key, arr);
  }

  const seenEmails = new Set<string>();
  const roster: RosterEntry[] = [];

  for (const u of usersRes.rows) {
    const memberId = String(u.member_id ?? "");
    const email = String(u.email ?? "");
    const userRegs = regsByEmail.get(email.toLowerCase()) ?? [];
    if (scopedTrack && userRegs.length === 0) continue;
    seenEmails.add(email.toLowerCase());
    const primaryReg = userRegs[0];
    const att =
      attByKey.get(memberId.toUpperCase()) ||
      (primaryReg ? attByKey.get(primaryReg.registrationId.toUpperCase()) : undefined);

    roster.push({
      participantKey: memberId,
      memberId,
      registrationId: primaryReg?.registrationId ?? "",
      fullName: String(u.full_name ?? ""),
      email,
      collegeName: String(u.college_name ?? "") || primaryReg?.collegeName || "",
      department: String(u.department ?? ""),
      yearOfStudy: String(u.year_of_study ?? ""),
      studentId: String(u.student_id ?? ""),
      mobileNumber: String(u.mobile_number ?? "") || primaryReg?.mobileNumber || "",
      trackTitle: userRegs.map((r) => r.trackTitle).join(", ") || "General Pass",
      checkedInAt: att?.checkedInAt ?? null,
      checkedInBy: att?.checkedInBy ?? null,
    });
  }

  for (const row of regRes.rows) {
    const reg = mapRegistrationSummary(row);
    if (seenEmails.has(reg.email.toLowerCase())) continue;
    const att = attByKey.get(reg.registrationId.toUpperCase());
    roster.push({
      participantKey: reg.registrationId,
      memberId: "",
      registrationId: reg.registrationId,
      fullName: reg.fullName,
      email: reg.email,
      collegeName: reg.collegeName,
      department: reg.department,
      yearOfStudy: reg.yearOfStudy,
      studentId: reg.studentId,
      mobileNumber: reg.mobileNumber,
      trackTitle: reg.trackTitle,
      checkedInAt: att?.checkedInAt ?? null,
      checkedInBy: att?.checkedInBy ?? null,
    });
  }

  return roster;
}
