export function getEnv() {
  const isProd = process.env.NODE_ENV === "production";
  const databaseUrl =
    process.env.DATABASE_URL ?? "postgres://fiqih:fiqih@localhost:5402/falah_asn";
  const sessionSecret =
    process.env.SESSION_SECRET ??
    (isProd ? "" : "falah-asn-dev-session-secret-change-in-production-2026");

  if (isProd && sessionSecret.length < 16) {
    throw new Error("SESSION_SECRET wajib diisi minimal 16 karakter di production.");
  }

  const defaultAppUrl = isProd ? "http://localhost:3000" : "http://localhost:5173";
  const appUrl = (process.env.APP_URL ?? defaultAppUrl).replace(/\/+$/, "");
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const adminEmails = (process.env.ADMIN_EMAILS ?? "admin@falah-asn.local")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  // Dev quick login hanya aktif saat bukan production dan ENABLE_DEV_AUTH="true"
  const enableDevAuth = !isProd && process.env.ENABLE_DEV_AUTH === "true";

  return {
    isProd,
    databaseUrl,
    sessionSecret,
    appUrl,
    googleClientId,
    googleClientSecret,
    isGoogleOAuthConfigured: Boolean(googleClientId && googleClientSecret),
    adminEmails,
    enableDevAuth,
  };
}

export function isAdminEmail(email: string): boolean {
  const { adminEmails } = getEnv();
  return adminEmails.includes(email.trim().toLowerCase());
}
