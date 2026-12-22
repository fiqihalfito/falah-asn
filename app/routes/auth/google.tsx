import { redirect } from "react-router";
import type { Route } from "./+types/google";
import { getEnv } from "~/lib/env.server";
import { buildGoogleAuthUrl, generatePkcePair } from "~/lib/google-oauth.server";
import {
  commitAuthCookieSession,
  generateSecureToken,
  getAuthCookieSession,
} from "~/lib/session.server";

export async function loader({ request }: Route.LoaderArgs) {
  const env = getEnv();
  if (!env.isGoogleOAuthConfigured) {
    throw redirect("/login?error=Google+OAuth+belum+dikonfigurasi+di+.env");
  }

  const url = new URL(request.url);
  const rawNext = url.searchParams.get("next");
  const next =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : "/dashboard";

  const state = generateSecureToken(16);
  const { verifier, challenge } = generatePkcePair();

  const cookieSession = await getAuthCookieSession(request);
  cookieSession.set("oauthState", state);
  cookieSession.set("oauthVerifier", verifier);
  cookieSession.set("oauthNext", next);

  const authUrl = buildGoogleAuthUrl({
    request,
    state,
    codeChallenge: challenge,
  });

  throw redirect(authUrl, {
    headers: {
      "Set-Cookie": await commitAuthCookieSession(cookieSession),
    },
  });
}
