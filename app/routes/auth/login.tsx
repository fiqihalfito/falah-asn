import { Form, Link, redirect } from "react-router";
import type { Route } from "./+types/login";
import { getEnv } from "~/lib/env.server";
import { getAuthCookieSession, getUserFromRequest } from "~/lib/session.server";
import { BrandLogo, BrandMark } from "~/components/brand-logo";
import { ThemeMenuToggle } from "~/components/theme-toggle";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ShieldCheckIcon,
  UserIcon,
} from "lucide-react";

export function headers(): HeadersInit {
  return {
    "X-Robots-Tag": "noindex, follow",
    "Cache-Control": "private, no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}

export function meta(): Route.MetaDescriptors {
  return [
    { title: "Masuk — Falah ASN" },
    {
      name: "description",
      content: "Masuk dengan akun Google untuk mengikuti Tryout SKD CPNS dan Latihan Soal CAT di Falah ASN.",
    },
    { name: "robots", content: "noindex, follow" },
  ];
}

function sanitizeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/dashboard";
  return next;
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUserFromRequest(request);
  const url = new URL(request.url);
  const next = sanitizeNext(url.searchParams.get("next"));
  if (user) {
    throw redirect(next);
  }

  const env = getEnv();
  const cookieSession = await getAuthCookieSession(request);
  const error = url.searchParams.get("error") ?? cookieSession.get("toastError") ?? null;

  return {
    next,
    error,
    isGoogleConfigured: env.isGoogleOAuthConfigured,
    enableDevAuth: env.enableDevAuth,
  };
}

export default function LoginPage({ loaderData }: Route.ComponentProps) {
  const { next, error, isGoogleConfigured, enableDevAuth } = loaderData;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link
          to="/"
          className="shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo />
        </Link>
        <ThemeMenuToggle />
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 pb-16">
        <Card>
          <CardHeader className="text-center">
            <BrandMark variant="mark" className="mx-auto mb-1 size-11" />
            <CardTitle className="text-2xl tracking-tight">Masuk ke Falah ASN</CardTitle>
            <CardDescription>
              Gunakan akun Google (Gmail) Anda untuk mengikuti Tryout SKD, menyimpan progres ujian, dan masuk leaderboard.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircleIcon />
                <AlertTitle>Gagal Masuk</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Form method="get" action="/auth/google">
              <input type="hidden" name="next" value={next} />
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={!isGoogleConfigured}
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  data-icon="inline-start"
                  className="fill-current"
                >
                  <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                </svg>
                Masuk dengan Google (Gmail)
              </Button>
            </Form>

            {!isGoogleConfigured && (
              <Alert>
                <AlertCircleIcon />
                <AlertTitle>Google OAuth Belum Diatur</AlertTitle>
                <AlertDescription>
                  Isi <code>GOOGLE_CLIENT_ID</code> dan <code>GOOGLE_CLIENT_SECRET</code> pada file <code>.env</code> untuk mengaktifkan login Gmail di lokal atau produksi.
                </AlertDescription>
              </Alert>
            )}

            {enableDevAuth && (
              <>
                <div className="flex items-center gap-3 py-1">
                  <Separator className="flex-1" />
                  <Badge variant="secondary">Mode Development</Badge>
                  <Separator className="flex-1" />
                </div>

                <div className="flex flex-col gap-2">
                  <Form method="post" action="/auth/dev-login">
                    <input type="hidden" name="role" value="participant" />
                    <input type="hidden" name="next" value={next} />
                    <Button type="submit" variant="outline" className="w-full justify-start">
                      <UserIcon data-icon="inline-start" />
                      Login Cepat Peserta (Budi Santoso)
                    </Button>
                  </Form>
                  <Form method="post" action="/auth/dev-login">
                    <input type="hidden" name="role" value="admin" />
                    <input type="hidden" name="next" value="/admin" />
                    <Button type="submit" variant="outline" className="w-full justify-start">
                      <ShieldCheckIcon data-icon="inline-start" />
                      Login Cepat Admin (admin@falah-asn.local)
                    </Button>
                  </Form>
                </div>
                <p className="text-center text-xs text-muted-foreground">
                  Tombol ini otomatis nonaktif di production build.
                </p>
              </>
            )}
          </CardContent>

          <CardFooter className="flex flex-col gap-2 border-t pt-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <CheckCircle2Icon className="size-3.5 text-success" />
              <span>Waktu ujian akurat &amp; jawaban tersimpan otomatis</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2Icon className="size-3.5 text-success" />
              <span>Masuk aman dan praktis menggunakan akun Google</span>
            </div>
          </CardFooter>
        </Card>
      </main>
    </div>
  );
}
