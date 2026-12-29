import { createCookieSessionStorage } from "react-router";
import { and, eq, gt } from "drizzle-orm";
import { db } from "~/db";
import { sessions, users, type User } from "~/db/schema";
import { getEnv } from "./env.server";

type SessionData = {
  sessionToken?: string;
  oauthState?: string;
  oauthVerifier?: string;
  oauthNext?: string;
};

type SessionFlashData = {
  toastError?: string;
  toastSuccess?: string;
};

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 14; // 14 hari

function createStorage() {
  const env = getEnv();
  return createCookieSessionStorage<SessionData, SessionFlashData>({
    cookie: {
      name: "__falah_session",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(SESSION_DURATION_MS / 1000),
      secrets: [env.sessionSecret],
      secure: env.isProd,
    },
  });
}

let cachedStorage: ReturnType<typeof createStorage> | null = null;
function getStorage() {
  cachedStorage ??= createStorage();
  return cachedStorage;
}

export function hashTokenSha256(token: string): string {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(token);
  return hasher.digest("hex");
}

export function generateSecureToken(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function getAuthCookieSession(request: Request) {
  return getStorage().getSession(request.headers.get("Cookie"));
}

export async function commitAuthCookieSession(
  session: Awaited<ReturnType<typeof getAuthCookieSession>>,
) {
  return getStorage().commitSession(session);
}

export async function destroyAuthCookieSession(
  session: Awaited<ReturnType<typeof getAuthCookieSession>>,
) {
  return getStorage().destroySession(session);
}

export type SafeUser = Pick<User, "id" | "email" | "name" | "avatarUrl" | "role">;

export async function getUserFromRequest(request: Request): Promise<SafeUser | null> {
  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader || !cookieHeader.includes("__falah_session")) {
    return null;
  }

  const cookieSession = await getAuthCookieSession(request);
  const rawToken = cookieSession.get("sessionToken");
  if (!rawToken) return null;

  const tokenHash = hashTokenSha256(rawToken);
  const now = new Date();

  const row = await db.query.sessions.findFirst({
    where: {
      tokenHash,
    },
    with: {
      user: {
        columns: {
          id: true,
          email: true,
          name: true,
          avatarUrl: true,
          role: true,
        },
      },
    },
  });

  if (!row || row.expiresAt.getTime() <= now.getTime()) {
    return null;
  }

  return row.user;
}

export async function createUserSessionResponse(params: {
  request: Request;
  userId: string;
  redirectTo: string;
}): Promise<{ headers: Headers; rawToken: string }> {
  const rawToken = generateSecureToken(32);
  const tokenHash = hashTokenSha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await db.insert(sessions).values({
    userId: params.userId,
    tokenHash,
    expiresAt,
  });

  const cookieSession = await getAuthCookieSession(params.request);
  cookieSession.set("sessionToken", rawToken);
  cookieSession.unset("oauthState");
  cookieSession.unset("oauthVerifier");
  cookieSession.unset("oauthNext");

  const headers = new Headers();
  headers.append("Set-Cookie", await commitAuthCookieSession(cookieSession));
  return { headers, rawToken };
}

export async function revokeSessionFromRequest(request: Request): Promise<Headers> {
  const cookieSession = await getAuthCookieSession(request);
  const rawToken = cookieSession.get("sessionToken");
  if (rawToken) {
    const tokenHash = hashTokenSha256(rawToken);
    await db
      .delete(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date(0))));
  }
  const headers = new Headers();
  headers.append("Set-Cookie", await destroyAuthCookieSession(cookieSession));
  return headers;
}

export async function findOrCreateGoogleUser(profile: {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  isAdmin: boolean;
}): Promise<{ user: SafeUser; isNewUser: boolean }> {
  const emailLower = profile.email.trim().toLowerCase();
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, emailLower));

  if (existing) {
    const nextRole = profile.isAdmin ? "admin" : existing.role;
    const [updated] = await db
      .update(users)
      .set({
        googleId: existing.googleId ?? profile.googleId,
        name: profile.name || existing.name,
        avatarUrl: profile.avatarUrl ?? existing.avatarUrl,
        role: nextRole,
      })
      .where(eq(users.id, existing.id))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        avatarUrl: users.avatarUrl,
        role: users.role,
      });
    return { user: updated, isNewUser: false };
  }

  const [created] = await db
    .insert(users)
    .values({
      googleId: profile.googleId,
      email: emailLower,
      name: profile.name,
      avatarUrl: profile.avatarUrl ?? null,
      role: profile.isAdmin ? "admin" : "participant",
    })
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      avatarUrl: users.avatarUrl,
      role: users.role,
    });
  return { user: created, isNewUser: true };
}
