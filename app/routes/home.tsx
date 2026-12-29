import { data, Link } from "react-router";
import type { Route } from "./+types/home";
import { getUserFromRequest } from "~/lib/session.server";
import { formatMinutesLabel, formatRelativeRemainingId } from "~/lib/cpns-rules";
import {
  buildHomeJsonLd,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_IMAGE_TYPE,
  HOME_FAQ_ITEMS,
  HOME_SEO,
  SITE_LOCALE,
  SITE_NAME,
  toAbsoluteUrl,
} from "~/lib/seo";
import {
  formatDateTimeWib,
  getLandingPublicSnapshot,
  resolveSiteOrigin,
} from "~/lib/seo.server";
import { BrandLogo } from "~/components/brand-logo";
import { ThemeQuickToggle } from "~/components/theme-quick-toggle";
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
  BookOpenIcon,
  CalendarClockIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ClockIcon,
  FileTextIcon,
  HeartHandshakeIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TrophyIcon,
} from "lucide-react";

export function headers({ loaderHeaders }: Route.HeadersArgs): Headers {
  return loaderHeaders;
}

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  const origin = loaderData?.origin ?? "";
  const canonicalUrl = origin ? `${origin}/` : "/";
  const ogImageUrl = origin
    ? toAbsoluteUrl(origin, DEFAULT_OG_IMAGE_PATH)
    : DEFAULT_OG_IMAGE_PATH;
  const totalQuestions = loaderData?.totalQuestions ?? 0;

  return [
    { title: HOME_SEO.title },
    { name: "description", content: HOME_SEO.description },
    {
      name: "robots",
      content:
        "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
    },
    ...(origin
      ? [{ tagName: "link", rel: "canonical", href: canonicalUrl }]
      : []),
    { property: "og:type", content: "website" },
    { property: "og:locale", content: SITE_LOCALE },
    { property: "og:site_name", content: SITE_NAME },
    ...(origin ? [{ property: "og:url", content: canonicalUrl }] : []),
    { property: "og:title", content: HOME_SEO.title },
    { property: "og:description", content: HOME_SEO.description },
    { property: "og:image", content: ogImageUrl },
    { property: "og:image:type", content: DEFAULT_OG_IMAGE_TYPE },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: HOME_SEO.ogImageAlt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: HOME_SEO.title },
    { name: "twitter:description", content: HOME_SEO.description },
    { name: "twitter:image", content: ogImageUrl },
    { name: "twitter:image:alt", content: HOME_SEO.ogImageAlt },
    ...(origin
      ? [{ "script:ld+json": buildHomeJsonLd({ origin, totalQuestions }) }]
      : []),
  ];
}

interface LandingPackageView {
  id: string;
  slug: string;
  title: string;
  description: string;
  questionCount: number;
  durationLabel: string;
  availableFromIso: string | null;
  availableUntilIso: string | null;
  availableFromLabel: string;
  availableUntilLabel: string;
  relativeRemainingLabel: string;
}

export async function loader({ request }: Route.LoaderArgs) {
  const origin = resolveSiteOrigin(request);
  const [user, snapshot] = await Promise.all([
    getUserFromRequest(request),
    getLandingPublicSnapshot(),
  ]);

  const now = new Date();
  const nowMs = now.getTime();

  const activePackages = snapshot.packages
    .filter((pkg) => {
      const started = !pkg.availableFrom || new Date(pkg.availableFrom).getTime() <= nowMs;
      const notEnded = !pkg.availableUntil || new Date(pkg.availableUntil).getTime() > nowMs;
      return started && notEnded;
    })
    .sort((a, b) => {
      const aEnd = a.availableUntil
        ? new Date(a.availableUntil).getTime()
        : Number.POSITIVE_INFINITY;
      const bEnd = b.availableUntil
        ? new Date(b.availableUntil).getTime()
        : Number.POSITIVE_INFINITY;
      return aEnd - bEnd;
    });

  const upcomingPackages = snapshot.packages
    .filter((pkg) => pkg.availableFrom && new Date(pkg.availableFrom).getTime() > nowMs)
    .sort(
      (a, b) =>
        new Date(a.availableFrom!).getTime() - new Date(b.availableFrom!).getTime(),
    );

  const toPackageView = (
    pkg: (typeof snapshot.packages)[number],
    phase: "active" | "upcoming",
  ): LandingPackageView & { phase: "active" | "upcoming" } => ({
    id: pkg.id,
    slug: pkg.slug,
    title: pkg.title,
    description: pkg.description,
    questionCount: pkg.questionCount,
    durationLabel: formatMinutesLabel(pkg.durationMinutes),
    availableFromIso: pkg.availableFrom,
    availableUntilIso: pkg.availableUntil,
    availableFromLabel: pkg.availableFrom
      ? formatDateTimeWib(pkg.availableFrom)
      : "Sekarang",
    availableUntilLabel: pkg.availableUntil
      ? formatDateTimeWib(pkg.availableUntil)
      : "Fleksibel",
    relativeRemainingLabel:
      phase === "active"
        ? pkg.availableUntil
          ? formatRelativeRemainingId(pkg.availableUntil, now)
          : "Fleksibel"
        : formatRelativeRemainingId(pkg.availableFrom!, now),
    phase,
  });

  const featuredPackage = activePackages[0]
    ? toPackageView(activePackages[0], "active")
    : upcomingPackages[0]
      ? toPackageView(upcomingPackages[0], "upcoming")
      : null;

  const openPackages = [
    ...activePackages.map((p) => toPackageView(p, "active")),
    ...upcomingPackages.map((p) => toPackageView(p, "upcoming")),
  ].slice(0, 3);

  const responseHeaders = new Headers({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    Vary: "Cookie",
    "Cache-Control": user
      ? "private, no-cache"
      : "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
  });

  return data(
    {
      origin,
      isAuthenticated: Boolean(user),
      currentYear: Number(
        new Intl.DateTimeFormat("en-US", {
          year: "numeric",
          timeZone: "Asia/Jakarta",
        }).format(now),
      ),
      featuredPackage,
      openPackages,
      totalQuestions: snapshot.totalQuestions,
    },
    { headers: responseHeaders },
  );
}

const SUBTEST_SPECS = [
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
    desc: "Kemampuan Verbal, Numerik, dan Figural dengan tampilan rumus serta gambar yang jernih. Benar +5, salah/kosong 0.",
  },
  {
    code: "TKP",
    title: "Tes Karakteristik Pribadi",
    count: "45 soal",
    max: "225",
    pg: "166",
    desc: "Pelayanan Publik, Jejaring Kerja, Sosial Budaya, TIK, Profesionalisme, dan Anti Radikalisme. Skala nilai 1–5, kosong 0.",
  },
] as const;

const FEATURE_HIGHLIGHTS = [
  {
    icon: ClockIcon,
    title: "Waktu Ujian Fleksibel & Terjaga",
    desc: "Kerjakan tryout di waktu terbaikmu selama periode buka. Sisa waktu dan jawabanmu tetap aman tersimpan meski sinyal sempat terputus atau halaman dimuat ulang.",
  },
  {
    icon: ShieldCheckIcon,
    title: "Melatih Kejujuran & Mental Ujian",
    desc: "Suasana ujian dibuat jujur dan bebas distraksi seperti CAT BKN asli, membantumu melatih fokus, manajemen waktu, dan integritas sejak dini.",
  },
  {
    icon: TrophyIcon,
    title: "Pemeringkatan Nasional yang Adil",
    desc: "Ukur posisimu dibandingkan peserta lain secara transparan sesuai aturan pemeringkatan resmi BKN, lengkap dengan evaluasi skor per subtes.",
  },
  {
    icon: BookOpenIcon,
    title: "Soal Jernih & Evaluasi Menyeluruh",
    desc: "Soal hitungan numerik dan pola figural tampil tajam dan mudah dibaca di layar, disertai evaluasi jawaban agar setiap kesalahan menjadi pelajaran berharga.",
  },
] as const;

const BRAND_PILLARS = [
  {
    title: "Niat yang Lurus",
    desc: "Menjadikan amanah ASN sebagai jalan pengabdian dan kebermanfaatan.",
  },
  {
    title: "Ikhtiar yang Jujur",
    desc: "Berlatih sungguh-sungguh, disiplin waktu, dan menjauhi segala bentuk kecurangan.",
  },
  {
    title: "Hati yang Tenang",
    desc: "Berusaha maksimal lalu bertawakal penuh atas hasil terbaik yang diberikan.",
  },
] as const;

export default function HomePage({ loaderData }: Route.ComponentProps) {
  const {
    isAuthenticated,
    currentYear,
    featuredPackage,
    openPackages,
    totalQuestions,
  } = loaderData;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-40 border-b bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-8">
            <Link
              to="/"
              aria-label="Falah ASN — Beranda"
              className="shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BrandLogo />
            </Link>
            <nav
              aria-label="Navigasi beranda"
              className="hidden items-center gap-5 text-sm font-medium text-muted-foreground md:flex"
            >
              <a
                href="#struktur-skd"
                className="transition-colors hover:text-foreground"
              >
                Struktur SKD
              </a>
              <a
                href="#keunggulan"
                className="transition-colors hover:text-foreground"
              >
                Keunggulan
              </a>
              {openPackages.length > 0 && (
                <a
                  href="#jadwal-tryout"
                  className="transition-colors hover:text-foreground"
                >
                  Jadwal Tryout
                </a>
              )}
              <a href="#faq" className="transition-colors hover:text-foreground">
                FAQ
              </a>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeQuickToggle size="icon" />
            {isAuthenticated ? (
              <Button size="sm" render={<Link to="/dashboard" />} nativeButton={false}>
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Buka Dashboard</span>
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            ) : (
              <Button size="sm" render={<Link to="/login" />} nativeButton={false}>
                <span className="sm:hidden">Masuk</span>
                <span className="hidden sm:inline">Masuk dengan Google</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section
          aria-labelledby="heading-hero"
          className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20"
        >
          <div className="flex flex-col gap-6 lg:col-span-7">
            <Badge variant="secondary" className="w-fit gap-1.5">
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              Simulasi SKD CPNS Sesuai Standar Terbaru (KepmenPANRB)
            </Badge>
            <h1
              id="heading-hero"
              className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
            >
              Luruskan Niat, Maksimalkan Ikhtiar Tryout SKD CPNS
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Menjadi ASN bukan sekadar meraih NIP, melainkan amanah pengabdian untuk
              menebar manfaat dan menjemput keberkahan. Latih kesiapanmu lewat simulasi
              CAT SKD yang tenang, akurat, dan sesuai standar BKN — agar saat hari ujian
              tiba, kamu melangkah dengan percaya diri dan tawakal.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                render={<Link to={isAuthenticated ? "/tryouts" : "/login"} />}
                nativeButton={false}
              >
                {isAuthenticated ? "Lihat Tryout Terbuka" : "Ikut Tryout Gratis Sekarang"}
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={
                  <Link
                    to={isAuthenticated ? "/practice" : "/login?next=/practice"}
                  />
                }
                nativeButton={false}
              >
                Coba Paket Latihan
              </Button>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-muted-foreground">
              <li className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" aria-hidden="true" />
                {totalQuestions}+ soal terkurasi siap berlatih
              </li>
              <li className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" aria-hidden="true" />
                Jawaban tersimpan otomatis &amp; aman
              </li>
              <li className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" aria-hidden="true" />
                Tampilan nyaman di mata (terang &amp; gelap)
              </li>
            </ul>
          </div>

          {/* Featured Tryout Promo Card */}
          <aside aria-label="Tryout SKD pilihan" className="lg:col-span-5">
            {featuredPackage ? (
              <Card className="gap-0 overflow-hidden border-primary/25 py-0 shadow-lg">
                <CardHeader className="border-b bg-muted/40 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      variant={
                        featuredPackage.phase === "active" ? "default" : "secondary"
                      }
                    >
                      {featuredPackage.phase === "active"
                        ? "Sedang Dibuka"
                        : "Segera Dimulai"}
                    </Badge>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-background px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-border">
                      <CalendarClockIcon className="size-3.5" aria-hidden="true" />
                      {featuredPackage.phase === "active"
                        ? featuredPackage.availableUntilIso
                          ? `Tutup ${featuredPackage.relativeRemainingLabel}`
                          : "Periode Fleksibel"
                        : `Mulai ${featuredPackage.relativeRemainingLabel}`}
                    </span>
                  </div>
                  <CardTitle className="pt-2 text-xl leading-snug">
                    <h2>{featuredPackage.title}</h2>
                  </CardTitle>
                  {featuredPackage.description && (
                    <CardDescription className="line-clamp-3">
                      {featuredPackage.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="flex flex-col gap-3 p-5 text-sm">
                  <div className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3.5 py-2.5">
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <FileTextIcon className="size-4 text-primary" aria-hidden="true" />
                      Jumlah Soal &amp; Durasi
                    </span>
                    <span className="font-medium tabular-nums">
                      {featuredPackage.questionCount} soal ·{" "}
                      {featuredPackage.durationLabel}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2 rounded-lg border bg-background px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <CalendarIcon className="size-4 text-primary" aria-hidden="true" />
                      <span>Periode Pelaksanaan</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1 pl-6 text-xs text-muted-foreground sm:grid-cols-2">
                      <div>
                        <span className="block font-medium text-foreground">Buka</span>
                        {featuredPackage.availableFromIso ? (
                          <time dateTime={featuredPackage.availableFromIso}>
                            {featuredPackage.availableFromLabel}
                          </time>
                        ) : (
                          <span>{featuredPackage.availableFromLabel}</span>
                        )}
                      </div>
                      <div>
                        <span className="block font-medium text-foreground">Tutup</span>
                        {featuredPackage.availableUntilIso ? (
                          <time dateTime={featuredPackage.availableUntilIso}>
                            {featuredPackage.availableUntilLabel}
                          </time>
                        ) : (
                          <span>{featuredPackage.availableUntilLabel}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
                <CardFooter className="border-t bg-muted/30 pt-4">
                  <Button
                    size="lg"
                    className="w-full"
                    render={
                      <Link
                        to={
                          isAuthenticated
                            ? `/tryouts/${featuredPackage.slug}`
                            : `/login?next=${encodeURIComponent(`/tryouts/${featuredPackage.slug}`)}`
                        }
                      />
                    }
                    nativeButton={false}
                  >
                    {featuredPackage.phase === "active"
                      ? "Ikut Tryout Sekarang"
                      : "Lihat Detail Tryout"}
                    <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
                  </Button>
                </CardFooter>
              </Card>
            ) : (
              <Card className="gap-0 overflow-hidden border-primary/20 py-0 shadow-lg">
                <CardHeader className="border-b bg-muted/40 p-5">
                  <Badge variant="secondary" className="w-fit gap-1.5">
                    <BookOpenIcon className="size-3.5" aria-hidden="true" />
                    Latihan Mandiri
                  </Badge>
                  <CardTitle className="pt-2 text-xl">
                    <h2>Mulai Persiapan dengan Paket Latihan</h2>
                  </CardTitle>
                  <CardDescription>
                    Saat ini belum ada periode tryout SKD yang sedang dibuka. Sambil menanti
                    jadwal berikutnya, jaga konsistensi ikhtiarmu dengan mengerjakan paket
                    latihan TWK, TIU, dan TKP.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-5 text-sm text-muted-foreground">
                  <div className="flex items-center justify-between rounded-lg border bg-background px-3.5 py-2.5">
                    <span>Bank soal aktif siap dipakai</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {totalQuestions}+ soal
                    </span>
                  </div>
                </CardContent>
                <CardFooter className="border-t bg-muted/30 pt-4">
                  <Button
                    size="lg"
                    className="w-full"
                    render={
                      <Link
                        to={isAuthenticated ? "/practice" : "/login?next=/practice"}
                      />
                    }
                    nativeButton={false}
                  >
                    Mulai Latihan Soal
                    <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
                  </Button>
                </CardFooter>
              </Card>
            )}
          </aside>
        </section>

        {/* Standar SKD */}
        <section
          id="struktur-skd"
          aria-labelledby="heading-struktur-skd"
          className="scroll-mt-20 border-y bg-muted/30 py-14"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6">
            <div className="flex flex-col gap-2">
              <h2
                id="heading-struktur-skd"
                className="text-2xl font-semibold tracking-tight"
              >
                Struktur Penilaian SKD CPNS Resmi
              </h2>
              <p className="text-sm text-muted-foreground">
                Pahami bobot nilai dan ambang batas (passing grade) setiap subtes — total 110 soal dalam 100 menit — agar strategi belajarmu lebih terarah.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {SUBTEST_SPECS.map((item) => (
                <article key={item.code} className="h-full">
                  <Card className="h-full">
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <Badge variant="outline">{item.code}</Badge>
                        <span className="text-xs font-medium text-muted-foreground">
                          {item.count}
                        </span>
                      </div>
                      <CardTitle className="pt-1 text-lg">
                        <h3>{item.title}</h3>
                      </CardTitle>
                      <CardDescription>{item.desc}</CardDescription>
                    </CardHeader>
                    <CardFooter className="mt-auto justify-between border-t pt-4 text-sm">
                      <span className="text-muted-foreground">Passing Grade Umum</span>
                      <span className="font-semibold tabular-nums text-primary">
                        {item.pg} / {item.max}
                      </span>
                    </CardFooter>
                  </Card>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Keunggulan untuk Peserta */}
        <section
          id="keunggulan"
          aria-labelledby="heading-keunggulan"
          className="mx-auto flex max-w-7xl scroll-mt-20 flex-col gap-8 px-4 py-14 sm:px-6"
        >
          <div className="flex flex-col gap-2">
            <h2
              id="heading-keunggulan"
              className="text-2xl font-semibold tracking-tight"
            >
              Kenapa Berlatih Tryout di Falah ASN?
            </h2>
            <p className="text-sm text-muted-foreground">
              Dirancang dari sudut pandang peserta agar kamu bisa fokus penuh mengasah kemampuan tanpa terganggu kendala teknis.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURE_HIGHLIGHTS.map((feat) => {
              const Icon = feat.icon;
              return (
                <Card key={feat.title}>
                  <CardHeader>
                    <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <CardTitle className="pt-2 text-base">
                      <h3>{feat.title}</h3>
                    </CardTitle>
                    <CardDescription>{feat.desc}</CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>

          {/* Meluruskan Niat & Ajakan Ikut Tryout */}
          <Card
            aria-labelledby="heading-niat"
            className="border-primary/20 bg-primary/5"
          >
            <CardHeader className="gap-3">
              <div className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary">
                <HeartHandshakeIcon className="size-4" aria-hidden="true" />
                <span>Sebelum Melangkah Lebih Jauh</span>
              </div>
              <CardTitle className="text-2xl tracking-tight">
                <h2 id="heading-niat">
                  Bukan Sekadar Lulus, Tapi Menjemput Keberkahan
                </h2>
              </CardTitle>
              <CardDescription className="max-w-3xl text-base leading-relaxed text-foreground/80">
                Perjuangan menjadi ASN adalah perjalanan panjang yang menguji kesabaran.
                Mari niatkan setiap jam belajar dan setiap sesi tryout sebagai ikhtiar
                terbaik untuk mengabdi kepada masyarakat, menafkahi keluarga dari jalan
                yang halal, dan meraih ridha-Nya. Hasil terbaik adalah ketetapan Allah —
                tugas kita adalah mempersiapkan diri dengan jujur dan sungguh-sungguh.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {BRAND_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col gap-1 rounded-lg border bg-background/80 p-4"
                >
                  <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </CardContent>
            <CardFooter className="pt-2">
              <Button
                size="lg"
                render={<Link to={isAuthenticated ? "/tryouts" : "/login"} />}
                nativeButton={false}
              >
                {isAuthenticated ? "Mulai Tryout Sekarang" : "Daftar Gratis & Mulai Ikhtiar"}
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            </CardFooter>
          </Card>

          {openPackages.length > 0 && (
            <section
              id="jadwal-tryout"
              aria-labelledby="heading-jadwal-tryout"
              className="flex scroll-mt-20 flex-col gap-4 pt-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="heading-jadwal-tryout"
                    className="text-2xl font-semibold tracking-tight"
                  >
                    Jadwal Tryout SKD Terbuka
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Pilih jadwal terbaikmu dan uji kesiapan SKD sebelum periode tryout ditutup.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link to={isAuthenticated ? "/tryouts" : "/login"} />}
                  nativeButton={false}
                >
                  Lihat Semua Paket
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {openPackages.map((pkg) => (
                  <article key={pkg.id} className="flex flex-col">
                    <Card className="flex h-full flex-col">
                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">Tryout SKD</Badge>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClockIcon className="size-3.5" aria-hidden="true" />
                            {pkg.relativeRemainingLabel}
                          </span>
                        </div>
                        <CardTitle className="pt-1 text-lg">
                          <h3>{pkg.title}</h3>
                        </CardTitle>
                        <CardDescription className="line-clamp-2">
                          {pkg.description}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="mt-auto flex flex-col gap-1 text-xs text-muted-foreground">
                        <span>
                          {pkg.questionCount} soal · {pkg.durationLabel}
                        </span>
                        {pkg.availableUntilIso && (
                          <span>
                            Tutup:{" "}
                            <time dateTime={pkg.availableUntilIso}>
                              {pkg.availableUntilLabel}
                            </time>
                          </span>
                        )}
                      </CardContent>
                      <CardFooter className="border-t pt-4">
                        <Button
                          className="w-full"
                          render={
                            <Link
                              to={
                                isAuthenticated
                                  ? `/tryouts/${pkg.slug}`
                                  : `/login?next=${encodeURIComponent(`/tryouts/${pkg.slug}`)}`
                              }
                            />
                          }
                          nativeButton={false}
                        >
                          Detail &amp; Mulai Tryout
                        </Button>
                      </CardFooter>
                    </Card>
                  </article>
                ))}
              </div>
            </section>
          )}
        </section>

        {/* FAQ — Native HTML <details>/<summary> (zero JS, 1:1 dengan FAQPage JSON-LD) */}
        <section
          id="faq"
          aria-labelledby="heading-faq"
          className="scroll-mt-20 border-t bg-muted/30 py-14"
        >
          <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 sm:px-6">
            <div className="flex flex-col gap-2">
              <h2 id="heading-faq" className="text-2xl font-semibold tracking-tight">
                Pertanyaan Umum Seputar Tryout SKD CPNS
              </h2>
              <p className="text-sm text-muted-foreground">
                Ringkasan informasi penting mengenai sistem CAT, passing grade resmi, dan cara mengikuti tryout di Falah ASN.
              </p>
            </div>
            <div className="flex flex-col divide-y rounded-xl border bg-card">
              {HOME_FAQ_ITEMS.map((item, idx) => (
                <details
                  key={item.question}
                  name="home-faq"
                  open={idx === 0}
                  className="group px-5 py-4"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-base font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <span>{item.question}</span>
                    <ChevronDownIcon
                      className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="pt-3 text-sm leading-relaxed text-muted-foreground">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t bg-card/50">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© {currentYear} Falah ASN — Simulasi CAT CPNS.</p>
          <nav aria-label="Tautan footer" className="flex flex-wrap items-center gap-4">
            <a href="#struktur-skd" className="transition-colors hover:text-foreground">
              Struktur SKD
            </a>
            <a href="#keunggulan" className="transition-colors hover:text-foreground">
              Keunggulan
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              FAQ
            </a>
            <Link
              to={isAuthenticated ? "/dashboard" : "/login"}
              className="transition-colors hover:text-foreground"
            >
              {isAuthenticated ? "Dashboard" : "Masuk"}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
