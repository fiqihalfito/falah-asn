import { Link } from "react-router";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Route } from "./+types/home";
import { db } from "~/db";
import { examPackages, packageQuestions, questions } from "~/db/schema";
import { getUserFromRequest } from "~/lib/session.server";
import {
  formatDateTimeId,
  formatMinutesLabel,
  formatRelativeRemainingId,
} from "~/lib/cpns-rules";
import { BrandLogo } from "~/components/app-shell";
import { ThemeMenuToggle } from "~/components/theme-toggle";
import { MathContent } from "~/components/math-content";
import { SafeSvg } from "~/components/safe-svg";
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
import {
  ArrowRightIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ClockIcon,
  FileSpreadsheetIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TrophyIcon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [
    { title: "Falah ASN — Platform Tryout & Simulasi CAT CPNS" },
    {
      name: "description",
      content:
        "Latihan dan tryout SKD CPNS sesuai standar CAT BKN terbaru: TWK, TIU (LaTeX & SVG figural), TKP skala 1–5, timer server-synced, dan leaderboard resmi.",
    },
  ];
}

const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 76" width="100%" height="76" role="img" aria-label="Contoh deret rotasi panah TIU">
  <rect x="6" y="8" width="60" height="60" rx="8" fill="none" stroke="currentColor" stroke-width="1.8" />
  <g transform="translate(36,38) rotate(0)"><line x1="0" y1="16" x2="0" y2="-13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><polygon points="0,-20 -7,-8 7,-8" fill="currentColor"/></g>
  <rect x="82" y="8" width="60" height="60" rx="8" fill="none" stroke="currentColor" stroke-width="1.8" />
  <g transform="translate(112,38) rotate(45)"><line x1="0" y1="16" x2="0" y2="-13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><polygon points="0,-20 -7,-8 7,-8" fill="currentColor"/></g>
  <rect x="158" y="8" width="60" height="60" rx="8" fill="none" stroke="currentColor" stroke-width="1.8" />
  <g transform="translate(188,38) rotate(90)"><line x1="0" y1="16" x2="0" y2="-13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><polygon points="0,-20 -7,-8 7,-8" fill="currentColor"/></g>
  <rect x="234" y="8" width="60" height="60" rx="8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="5 4" />
  <text x="264" y="46" font-size="24" font-weight="700" text-anchor="middle" fill="currentColor">?</text>
</svg>`;

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUserFromRequest(request);
  const now = new Date();

  const openPackages = await db
    .select({
      id: examPackages.id,
      slug: examPackages.slug,
      title: examPackages.title,
      description: examPackages.description,
      durationMinutes: examPackages.durationMinutes,
      availableFrom: examPackages.availableFrom,
      availableUntil: examPackages.availableUntil,
      questionCount: sql<number>`count(${packageQuestions.questionId})::int`,
    })
    .from(examPackages)
    .leftJoin(packageQuestions, eq(packageQuestions.packageId, examPackages.id))
    .where(and(eq(examPackages.status, "published"), eq(examPackages.mode, "tryout_skd")))
    .groupBy(examPackages.id)
    .orderBy(asc(examPackages.availableUntil))
    .limit(3);

  const [{ totalQuestions }] = await db
    .select({ totalQuestions: sql<number>`count(*)::int` })
    .from(questions)
    .where(eq(questions.isActive, true));

  return {
    user,
    serverNow: now.toISOString(),
    openPackages,
    totalQuestions,
  };
}

export default function HomePage({ loaderData }: Route.ComponentProps) {
  const { user, openPackages, totalQuestions, serverNow } = loaderData;
  const nowDate = new Date(serverNow);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-40 border-b bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeMenuToggle />
            {user ? (
              <Button size="sm" render={<Link to="/dashboard" />} nativeButton={false}>
                Buka Dashboard
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            ) : (
              <Button size="sm" render={<Link to="/login" />} nativeButton={false}>
                Masuk dengan Google
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <Badge variant="secondary" className="w-fit gap-1.5">
              <SparklesIcon className="size-3.5" />
              Sesuai Regulasi SKD CPNS Terbaru (KepmenPANRB)
            </Badge>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Persiapan SKD CPNS yang Tenang, Akurat, dan Serasa CAT Asli
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Kerjakan simulasi Tryout SKD kapan saja dalam periode fleksibel dengan timer
              sinkron server, rumus matematika LaTeX jernih, soal figural SVG tajam tanpa
              lemot, dan ranking transparan dengan aturan <em>tie-breaker</em> resmi BKN.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                render={<Link to={user ? "/tryouts" : "/login"} />}
                nativeButton={false}
              >
                {user ? "Lihat Tryout Terbuka" : "Mulai Gratis dengan Gmail"}
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={<Link to={user ? "/practice" : "/login?next=/practice"} />}
                nativeButton={false}
              >
                Coba Latihan Topik
              </Button>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" />
                {totalQuestions}+ bank soal aktif
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" />
                Auto-save & anti-hilang jawaban
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" />
                Mode terang & gelap nyaman di mata
              </span>
            </div>
          </div>

          {/* Interactive-feel Preview Card */}
          <div className="lg:col-span-5">
            <Card className="overflow-hidden border-primary/20 shadow-lg">
              <CardHeader className="border-b bg-muted/40 pb-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge>TIU · Numerik & Figural</Badge>
                  <span className="rounded-md bg-background px-2.5 py-1 font-mono text-sm font-semibold tabular-nums text-primary ring-1 ring-border">
                    01:24:18
                  </span>
                </div>
                <CardTitle className="pt-2 text-base">
                  Pratinjau Soal Tanpa Beban Gambar
                </CardTitle>
                <CardDescription>
                  Rumus dirender dengan KaTeX &amp; figural memakai SVG murni yang tajam di semua layar.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="rounded-lg border bg-background p-3.5 text-sm">
                  <MathContent
                    content={"Tentukan nilai berikut:\n\n$$\\sqrt{144} + \\frac{2^5 - 4}{\\sqrt{49}} = \\dots$$"}
                  />
                </div>
                <div className="rounded-lg border bg-background p-3.5">
                  <SafeSvg svg={PREVIEW_SVG} label="Pratinjau deret panah figural SVG" />
                </div>
              </CardContent>
              <CardFooter className="justify-between border-t bg-muted/30 py-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2Icon className="size-3.5 text-success" />
                  Tersimpan otomatis
                </span>
                <span>TWK 30 · TIU 35 · TKP 45</span>
              </CardFooter>
            </Card>
          </div>
        </section>

        {/* Standar SKD */}
        <section className="border-y bg-muted/30 py-14">
          <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6">
            <div className="flex flex-col gap-2">
              <h2 className="text-2xl font-semibold tracking-tight">
                Struktur Penilaian SKD CPNS Resmi
              </h2>
              <p className="text-sm text-muted-foreground">
                Konfigurasi ambang batas tersimpan dinamis di database sehingga selalu siap mengikuti KepmenPANRB terbaru.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  code: "TWK",
                  title: "Tes Wawasan Kebangsaan",
                  count: "30 soal",
                  max: "150",
                  pg: "65",
                  desc: "Nasionalisme, Integritas, Bela Negara, Pilar Negara, dan Bahasa Negara. Benar +5, salah/kosong 0.",
                },
                {
                  code: "TIU",
                  title: "Tes Intelegensia Umum",
                  count: "35 soal",
                  max: "175",
                  pg: "80",
                  desc: "Verbal, Numerik (LaTeX), dan Figural (SVG). Benar +5, salah/kosong 0.",
                },
                {
                  code: "TKP",
                  title: "Tes Karakteristik Pribadi",
                  count: "45 soal",
                  max: "225",
                  pg: "166",
                  desc: "Pelayanan Publik, Jejaring, Sosial Budaya, TIK, Profesionalisme & Anti Radikalisme. Skala 1–5, kosong 0.",
                },
              ].map((item) => (
                <Card key={item.code}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <Badge variant="outline">{item.code}</Badge>
                      <span className="text-xs font-medium text-muted-foreground">
                        {item.count}
                      </span>
                    </div>
                    <CardTitle className="pt-1 text-lg">{item.title}</CardTitle>
                    <CardDescription>{item.desc}</CardDescription>
                  </CardHeader>
                  <CardFooter className="justify-between border-t pt-4 text-sm">
                    <span className="text-muted-foreground">Passing Grade Umum</span>
                    <span className="font-semibold tabular-nums text-primary">
                      {item.pg} / {item.max}
                    </span>
                  </CardFooter>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Keunggulan Arsitektur */}
        <section className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-14 sm:px-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: ClockIcon,
                title: "Timer Server-Synced",
                desc: "Akurat meski refresh, tutup tab, atau jam perangkat tidak sinkron. Tanpa koneksi SSE berat.",
              },
              {
                icon: ShieldCheckIcon,
                title: "Integritas & Anti-Cheat",
                desc: "Kunci jawaban tersembunyi selama ujian, pencatatan pindah tab non-destruktif, dan proteksi tombol Back.",
              },
              {
                icon: TrophyIcon,
                title: "Leaderboard Adil",
                desc: "Paket soal sama (urutan & opsi diacak) dalam periode fleksibel 1–2 minggu agar server tetap ringan.",
              },
              {
                icon: FileSpreadsheetIcon,
                title: "Impor Soal CSV & JSON",
                desc: "Admin dapat mengelola soal, rumus LaTeX, dan SVG figural lengkap dengan validasi dry-run.",
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <Card key={feat.title}>
                  <CardHeader>
                    <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                      <Icon className="size-5" />
                    </div>
                    <CardTitle className="pt-2 text-base">{feat.title}</CardTitle>
                    <CardDescription>{feat.desc}</CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>

          {openPackages.length > 0 && (
            <div className="flex flex-col gap-4 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight">
                    Jadwal Tryout SKD Terbuka
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Pilih waktu terbaik Anda sebelum periode tryout ditutup.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link to={user ? "/tryouts" : "/login"} />}
                  nativeButton={false}
                >
                  Lihat Semua Paket
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {openPackages.map((pkg) => {
                  const remaining = pkg.availableUntil
                    ? formatRelativeRemainingId(pkg.availableUntil, nowDate)
                    : "Fleksibel";
                  return (
                    <Card key={pkg.id} className="flex flex-col">
                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">Tryout SKD</Badge>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClockIcon className="size-3.5" />
                            {remaining}
                          </span>
                        </div>
                        <CardTitle className="pt-1 text-lg">{pkg.title}</CardTitle>
                        <CardDescription className="line-clamp-2">
                          {pkg.description}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="mt-auto flex flex-col gap-1 text-xs text-muted-foreground">
                        <span>
                          {pkg.questionCount} soal · {formatMinutesLabel(pkg.durationMinutes)}
                        </span>
                        {pkg.availableUntil && (
                          <span>Tutup: {formatDateTimeId(pkg.availableUntil)}</span>
                        )}
                      </CardContent>
                      <CardFooter className="border-t pt-4">
                        <Button
                          className="w-full"
                          render={<Link to={`/tryouts/${pkg.slug}`} />}
                          nativeButton={false}
                        >
                          Detail &amp; Mulai Tryout
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t bg-card/50">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} Falah ASN — Simulasi CAT CPNS.</p>
          <p>Dirancang dengan React Router v8 · Bun · Drizzle ORM · shadcn/ui</p>
        </div>
      </footer>
    </div>
  );
}
