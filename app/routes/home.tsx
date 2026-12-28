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
  ClockIcon,
  FileTextIcon,
  HeartHandshakeIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TrophyIcon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  const title = "Falah ASN — Ikhtiar Tryout & Simulasi CAT SKD CPNS";
  const description =
    "Persiapkan diri menghadapi SKD CPNS dengan tryout CAT sesuai standar BKN, pembahasan lengkap TWK, TIU, dan TKP, serta pemeringkatan transparan. Luruskan niat, maksimalkan ikhtiar menuju ASN yang amanah dan berkah.";
  return [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Falah ASN" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:image", content: "/og-image.png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: "Falah ASN — Simulasi CAT SKD CPNS" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: "/og-image.png" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUserFromRequest(request);
  const now = new Date();
  const nowMs = now.getTime();

  const publishedPackages = await db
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
    .orderBy(asc(examPackages.availableUntil));

  const activePackages = publishedPackages
    .filter((pkg) => {
      const started = !pkg.availableFrom || new Date(pkg.availableFrom).getTime() <= nowMs;
      const notEnded = !pkg.availableUntil || new Date(pkg.availableUntil).getTime() > nowMs;
      return started && notEnded;
    })
    .sort((a, b) => {
      const aEnd = a.availableUntil ? new Date(a.availableUntil).getTime() : Number.POSITIVE_INFINITY;
      const bEnd = b.availableUntil ? new Date(b.availableUntil).getTime() : Number.POSITIVE_INFINITY;
      return aEnd - bEnd;
    });

  const upcomingPackages = publishedPackages
    .filter((pkg) => pkg.availableFrom && new Date(pkg.availableFrom).getTime() > nowMs)
    .sort(
      (a, b) =>
        new Date(a.availableFrom!).getTime() - new Date(b.availableFrom!).getTime(),
    );

  const featuredPackage = activePackages[0]
    ? { ...activePackages[0], phase: "active" as const }
    : upcomingPackages[0]
      ? { ...upcomingPackages[0], phase: "upcoming" as const }
      : null;

  const openPackages = [...activePackages, ...upcomingPackages].slice(0, 3);

  const [{ totalQuestions }] = await db
    .select({ totalQuestions: sql<number>`count(*)::int` })
    .from(questions)
    .where(eq(questions.isActive, true));

  return {
    user,
    serverNow: now.toISOString(),
    featuredPackage,
    openPackages,
    totalQuestions,
  };
}

export default function HomePage({ loaderData }: Route.ComponentProps) {
  const { user, featuredPackage, openPackages, totalQuestions, serverNow } = loaderData;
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
              Simulasi SKD CPNS Sesuai Standar Terbaru (KepmenPANRB)
            </Badge>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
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
                render={<Link to={user ? "/tryouts" : "/login"} />}
                nativeButton={false}
              >
                {user ? "Lihat Tryout Terbuka" : "Ikut Tryout Gratis Sekarang"}
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={<Link to={user ? "/practice" : "/login?next=/practice"} />}
                nativeButton={false}
              >
                Coba Paket Latihan
              </Button>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" />
                {totalQuestions}+ soal terkurasi siap berlatih
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" />
                Jawaban tersimpan otomatis &amp; aman
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2Icon className="size-4 text-success" />
                Tampilan nyaman di mata (terang &amp; gelap)
              </span>
            </div>
          </div>

          {/* Featured Tryout Promo Card */}
          <div className="lg:col-span-5">
            {featuredPackage ? (
              <Card className="gap-0 overflow-hidden border-primary/25 py-0 shadow-lg">
                <CardHeader className="border-b bg-muted/40 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      variant={featuredPackage.phase === "active" ? "default" : "secondary"}
                    >
                      {featuredPackage.phase === "active" ? "Sedang Dibuka" : "Segera Dimulai"}
                    </Badge>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-background px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-border">
                      <CalendarClockIcon className="size-3.5" />
                      {featuredPackage.phase === "active"
                        ? featuredPackage.availableUntil
                          ? `Tutup ${formatRelativeRemainingId(featuredPackage.availableUntil, nowDate)}`
                          : "Periode Fleksibel"
                        : `Mulai ${formatRelativeRemainingId(featuredPackage.availableFrom!, nowDate)}`}
                    </span>
                  </div>
                  <CardTitle className="pt-2 text-xl leading-snug">
                    {featuredPackage.title}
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
                      <FileTextIcon className="size-4 text-primary" />
                      Jumlah Soal &amp; Durasi
                    </span>
                    <span className="font-medium tabular-nums">
                      {featuredPackage.questionCount} soal ·{" "}
                      {formatMinutesLabel(featuredPackage.durationMinutes)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2 rounded-lg border bg-background px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <CalendarIcon className="size-4 text-primary" />
                      <span>Periode Pelaksanaan</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1 pl-6 text-xs text-muted-foreground sm:grid-cols-2">
                      <div>
                        <span className="block font-medium text-foreground">Buka</span>
                        <span>
                          {featuredPackage.availableFrom
                            ? formatDateTimeId(featuredPackage.availableFrom)
                            : "Sekarang"}
                        </span>
                      </div>
                      <div>
                        <span className="block font-medium text-foreground">Tutup</span>
                        <span>
                          {featuredPackage.availableUntil
                            ? formatDateTimeId(featuredPackage.availableUntil)
                            : "Fleksibel"}
                        </span>
                      </div>
                    </div>
                  </div>
                </CardContent>
                <CardFooter className="border-t bg-muted/30 pt-4">
                  <Button
                    size="lg"
                    className="w-full"
                    render={<Link to={`/tryouts/${featuredPackage.slug}`} />}
                    nativeButton={false}
                  >
                    {featuredPackage.phase === "active"
                      ? "Ikut Tryout Sekarang"
                      : "Lihat Detail Tryout"}
                    <ArrowRightIcon data-icon="inline-end" />
                  </Button>
                </CardFooter>
              </Card>
            ) : (
              <Card className="gap-0 overflow-hidden border-primary/20 py-0 shadow-lg">
                <CardHeader className="border-b bg-muted/40 p-5">
                  <Badge variant="secondary" className="w-fit gap-1.5">
                    <BookOpenIcon className="size-3.5" />
                    Latihan Mandiri
                  </Badge>
                  <CardTitle className="pt-2 text-xl">
                    Mulai Persiapan dengan Paket Latihan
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
                    render={<Link to={user ? "/practice" : "/login?next=/practice"} />}
                    nativeButton={false}
                  >
                    Mulai Latihan Soal
                    <ArrowRightIcon data-icon="inline-end" />
                  </Button>
                </CardFooter>
              </Card>
            )}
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
                Pahami bobot nilai dan ambang batas (passing grade) setiap subtes agar strategi belajarmu lebih terarah.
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
              ].map((item) => (
                <Card key={item.code} className="h-full">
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
                  <CardFooter className="mt-auto justify-between border-t pt-4 text-sm">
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

        {/* Keunggulan untuk Peserta */}
        <section className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-14 sm:px-6">
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold tracking-tight">
              Kenapa Berlatih Tryout di Falah ASN?
            </h2>
            <p className="text-sm text-muted-foreground">
              Dirancang dari sudut pandang peserta agar kamu bisa fokus penuh mengasah kemampuan tanpa terganggu kendala teknis.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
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

          {/* Meluruskan Niat & Ajakan Ikut Tryout */}
          <Card className="border-primary/20 bg-primary/5">
            <CardHeader className="gap-3">
              <div className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary">
                <HeartHandshakeIcon className="size-4" />
                <span>Sebelum Melangkah Lebih Jauh</span>
              </div>
              <CardTitle className="text-2xl tracking-tight">
                Bukan Sekadar Lulus, Tapi Menjemput Keberkahan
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
              {[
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
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col gap-1 rounded-lg border bg-background/80 p-4"
                >
                  <p className="text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </CardContent>
            <CardFooter className="pt-2">
              <Button
                size="lg"
                render={<Link to={user ? "/tryouts" : "/login"} />}
                nativeButton={false}
              >
                {user ? "Mulai Tryout Sekarang" : "Daftar Gratis & Mulai Ikhtiar"}
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </CardFooter>
          </Card>

          {openPackages.length > 0 && (
            <div className="flex flex-col gap-4 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight">
                    Jadwal Tryout SKD Terbuka
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Pilih jadwal terbaikmu dan uji kesiapan SKD sebelum periode tryout ditutup.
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
          <p>Teman ikhtiar meraih ASN yang amanah dan penuh keberkahan.</p>
        </div>
      </footer>
    </div>
  );
}
