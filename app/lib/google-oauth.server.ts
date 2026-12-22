import { getEnv } from "./env.server";
import { base64UrlEncode } from "./session.server";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export function generatePkcePair(): { verifier: string; challenge: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = base64UrlEncode(bytes);

  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(verifier);
  const digest = hasher.digest();
  const challenge = base64UrlEncode(new Uint8Array(digest));

  return { verifier, challenge };
}

export function getGoogleRedirectUri(request: Request): string {
  const env = getEnv();
  const base = env.appUrl || new URL(request.url).origin;
  return `${base}/auth/google/callback`;
}

export function buildGoogleAuthUrl(params: {
  request: Request;
  state: string;
  codeChallenge: string;
}): string {
  const env = getEnv();
  if (!env.isGoogleOAuthConfigured) {
    throw new Error("Kredensial Google OAuth belum dikonfigurasi di .env");
  }

  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", env.googleClientId);
  url.searchParams.set("redirect_uri", getGoogleRedirectUri(params.request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export type GoogleProfile = {
  sub: string;
  email: string;
  email_verified?: boolean;
  name: string;
  picture?: string;
};

export async function exchangeGoogleCodeForProfile(params: {
  request: Request;
  code: string;
  codeVerifier: string;
}): Promise<GoogleProfile> {
  const env = getEnv();
  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: getGoogleRedirectUri(params.request),
      grant_type: "authorization_code",
      code_verifier: params.codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Gagal menukar kode OAuth Google (${tokenRes.status}): ${errText}`);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("Access token tidak ditemukan dari respons Google OAuth.");
  }

  const profileRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!profileRes.ok) {
    throw new Error(`Gagal mengambil profil Google (${profileRes.status}).`);
  }

  const profile = (await profileRes.json()) as GoogleProfile;
  if (!profile.sub || !profile.email) {
    throw new Error("Data profil Google tidak lengkap.");
  }

  return profile;
}
