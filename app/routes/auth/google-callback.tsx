import { redirect } from "react-router";
import type { Route } from "./+types/google-callback";
import { isAdminEmail } from "~/lib/env.server";
import { exchangeGoogleCodeForProfile } from "~/lib/google-oauth.server";
import {
  createUserSessionResponse,
  findOrCreateGoogleUser,
  getAuthCookieSession,
} from "~/lib/session.server";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    throw redirect(`/login?error=${encodeURIComponent("Login Google dibatalkan.")}`);
  }

  const cookieSession = await getAuthCookieSession(request);
  const expectedState = cookieSession.get("oauthState");
  const verifier = cookieSession.get("oauthVerifier");
  const next = cookieSession.get("oauthNext") ?? "/dashboard";

  if (!code || !state || !expectedState || !verifier || state !== expectedState) {
    throw redirect(
      `/login?error=${encodeURIComponent("Validasi keamanan OAuth gagal. Silakan coba lagi.")}`,
    );
  }

  try {
    const profile = await exchangeGoogleCodeForProfile({
      request,
      code,
      codeVerifier: verifier,
    });

    const { user, isNewUser } = await findOrCreateGoogleUser({
      googleId: profile.sub,
      email: profile.email,
      name: profile.name || profile.email.split("@")[0] || "Peserta",
      avatarUrl: profile.picture ?? null,
      isAdmin: isAdminEmail(profile.email),
    });

    const targetPath = next.startsWith("/") ? next : "/dashboard";
    const targetUrl = new URL(targetPath, url.origin);
    if (isNewUser) {
      targetUrl.searchParams.set("registered", "1");
    }
    const redirectTo = `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;

    const { headers } = await createUserSessionResponse({
      request,
      userId: user.id,
      redirectTo,
    });

    return redirect(redirectTo, { headers });
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    throw redirect(
      `/login?error=${encodeURIComponent("Terjadi kesalahan saat memverifikasi akun Google.")}`,
    );
  }
}
