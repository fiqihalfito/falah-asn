import { Link } from "react-router";
import { and, desc, eq, sql } from "drizzle-orm";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { Route } from "./+types/dashboard";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examAttempts, examPackages, packageQuestions } from "~/db/schema";
import {
  formatDateTimeId,
  formatDurationId,
  formatMinutesLabel,
  formatRelativeRemainingId,
} from "~/lib/cpns-rules";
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
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "~/components/ui/chart";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  ArrowRightIcon,
  AwardIcon,
  BookOpenCheckIcon,
  CalendarClockIcon,
  CalendarIcon,
  ClipboardListIcon,
  PlayCircleIcon,
  TargetIcon,
  TrendingUpIcon,
  TrophyIcon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Dashboard Peserta — Falah ASN" }];
}

const scoreChartConfig = {
  twk: { label: "TWK", color: "var(--chart-1)" },
  tiu: { label: "TIU", color: "var(--chart-2)" },
  tkp: { label: "TKP", color: "var(--chart-3)" },
} satisfies ChartConfig;

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const now = new Date();

  const [allAttempts, publishedPackages] = await Promise.all([
    db
      .select()
      .from(examAttempts)
      .where(eq(examAttempts.userId, user.id))
      .orderBy(desc(examAttempts.createdAt)),
    db
      .select({
        id: examPackages.id,
        slug: examPackages.slug,
        title: examPackages.title,
        description: examPackages.description,
        durationMinutes: examPackages.durationMinutes,
        availableFrom: examPackages.availableFrom,
        availableUntil: examPackages.availableUntil,
        enforceHardCutoff: examPackages.enforceHardCutoff,
        questionCount: sql<number>`count(${packageQuestions.questionId})::int`,
      })
      .from(examPackages)
      .leftJoin(packageQuestions, eq(packageQuestions.packageId, examPackages.id))
      .where(and(eq(examPackages.status, "published"), eq(examPackages.mode, "tryout_skd")))
      .groupBy(examPackages.id)
      .orderBy(desc(examPackages.createdAt)),
  ]);

  const activeAttempt = allAttempts.find(
    (a) => a.status === "in_progress" && a.endsAt.getTime() > now.getTime(),
  );

  const finishedTryouts = allAttempts.filter(
    (a) => a.mode === "tryout_skd" && a.status !== "in_progress",
  );
  const finishedPractice = allAttempts.filter(
    (a) => a.mode === "practice" && a.status !== "in_progress",
  );

  const avgScore =
    finishedTryouts.length > 0
      ? Math.round(
          finishedTryouts.reduce((acc, a) => acc + a.totalScore, 0) /
            finishedTryouts.length,
        )
      : 0;
  const passedCount = finishedTryouts.filter((a) => a.passedAll).length;

  const attemptByPackage = new Map(
    allAttempts
      .filter((a) => a.packageId && a.mode === "tryout_skd")
      .map((a) => [a.packageId!, a]),
  );

  const chartData = [...finishedTryouts, ...finishedPractice]
    .slice(0, 6)
    .reverse()
    .map((a, i) => ({
      name: a.mode === "tryout_skd" ? `TO ${i + 1}` : `Lat ${i + 1}`,
      twk: a.twkScore,
      tiu: a.tiuScore,
      tkp: a.tkpScore,
    }));

  return {
    user,
    serverNow: now.toISOString(),
    activeAttempt: activeAttempt
      ? {
          id: activeAttempt.id,
          title: activeAttempt.title,
          mode: activeAttempt.mode,
          remainingSeconds: Math.max(
            0,
            Math.floor((activeAttempt.endsAt.getTime() - now.getTime()) / 1000),
          ),
        }
      : null,
    stats: {
      tryoutCount: finishedTryouts.length,
      practiceCount: finishedPractice.length,
      avgScore,
      passedCount,
    },
    packages: publishedPackages.map((pkg) => {
      const attempt = attemptByPackage.get(pkg.id);
      return {
        ...pkg,
        attemptStatus: attempt?.status ?? null,
        attemptId: attempt?.id ?? null,
        attemptScore: attempt?.totalScore ?? null,
        attemptPassed: attempt?.passedAll ?? null,
      };
    }),
    chartData,
  };
}

export default function DashboardPage({ loaderData }: Route.ComponentProps) {
  const { user, serverNow, activeAttempt, stats, packages, chartData } = loaderData;
  const nowDate = new Date(serverNow);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">Selamat datang kembali,</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {user.name}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link to="/practice" />} nativeButton={false}>
            <BookOpenCheckIcon data-icon="inline-start" />
            Latihan Topik
          </Button>
          <Button render={<Link to="/tryouts" />} nativeButton={false}>
            <ClipboardListIcon data-icon="inline-start" />
            Lihat Tryout SKD
          </Button>
        </div>
      </div>

      {/* Resume active attempt */}
      {activeAttempt && (
        <Alert className="border-primary/40 bg-accent/60">
          <PlayCircleIcon />
          <AlertTitle className="flex flex-wrap items-center justify-between gap-2">
            <span>Ujian Sedang Berlangsung: {activeAttempt.title}</span>
            <Badge variant="secondary" className="font-mono tabular-nums">
              Sisa {formatDurationId(activeAttempt.remainingSeconds)}
            </Badge>
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>
              Timer terus berjalan di server. Jawaban terakhir Anda sudah tersimpan aman.
            </span>
            <Button
              size="sm"
              render={<Link to={`/exam/${activeAttempt.id}`} />}
              nativeButton={false}
            >
              Lanjutkan Ujian
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Tryout Selesai
              <TrophyIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{stats.tryoutCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Simulasi SKD ber-leaderboard
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Rata-rata Skor
              <TrendingUpIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{stats.avgScore}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Dari seluruh tryout selesai
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Lulus Passing Grade
              <AwardIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{stats.passedCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Melampaui TWK, TIU, &amp; TKP
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Latihan Selesai
              <TargetIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{stats.practiceCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Sesi acak per kategori/topik
          </CardContent>
        </Card>
      </div>

      {/* Main grid: Tryouts + Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">Paket Tryout SKD Aktif</h2>
            <Button
              variant="ghost"
              size="sm"
              render={<Link to="/tryouts" />}
              nativeButton={false}
            >
              Semua
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          </div>

          {packages.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ClipboardListIcon />
                </EmptyMedia>
                <EmptyTitle>Belum Ada Paket Tryout</EmptyTitle>
                <EmptyDescription>
                  Sambil menunggu jadwal tryout berikutnya, Anda dapat langsung berlatih per topik.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button render={<Link to="/practice" />} nativeButton={false}>
                  Mulai Latihan Topik
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="flex flex-col gap-4">
              {packages.map((pkg) => {
                const nowMs = nowDate.getTime();
                const fromMs = pkg.availableFrom
                  ? new Date(pkg.availableFrom).getTime()
                  : null;
                const untilMs = pkg.availableUntil
                  ? new Date(pkg.availableUntil).getTime()
                  : null;
                const isUpcoming = fromMs !== null && nowMs < fromMs;
                const isEnded = untilMs !== null && nowMs >= untilMs;
                const remainingMins = untilMs
                  ? Math.floor((untilMs - nowMs) / 60000)
                  : null;
                const isNearEnd =
                  !isUpcoming &&
                  !isEnded &&
                  remainingMins !== null &&
                  remainingMins < pkg.durationMinutes;

                const statusBadge = pkg.attemptStatus === "in_progress"
                  ? { label: "Sedang Dikerjakan", variant: "default" as const }
                  : pkg.attemptStatus
                    ? { label: "Selesai", variant: "default" as const }
                    : isEnded
                      ? { label: "Berakhir", variant: "destructive" as const }
                      : isUpcoming
                        ? { label: "Akan Datang", variant: "outline" as const }
                        : { label: "Terbuka", variant: "secondary" as const };

                return (
                  <Card key={pkg.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={statusBadge.variant}>
                            {statusBadge.label}
                          </Badge>
                          {isNearEnd && !pkg.attemptStatus && (
                            <Badge variant="outline" className="border-warning text-warning-ink bg-warning/20">
                              Sisa periode &lt; durasi
                            </Badge>
                          )}
                        </div>
                        {isUpcoming && pkg.availableFrom ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
                            <CalendarClockIcon className="size-3.5 text-muted-foreground" />
                            Dibuka {formatRelativeRemainingId(pkg.availableFrom, nowDate)}
                          </span>
                        ) : !isEnded && pkg.availableUntil ? (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClockIcon className="size-3.5" />
                            Tutup {formatRelativeRemainingId(pkg.availableUntil, nowDate)}
                          </span>
                        ) : isEnded ? (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClockIcon className="size-3.5" />
                            Periode selesai
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClockIcon className="size-3.5" />
                            Jadwal fleksibel
                          </span>
                        )}
                      </div>
                      <CardTitle className="pt-1 text-lg">{pkg.title}</CardTitle>
                      <CardDescription className="line-clamp-2">
                        {pkg.description}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="pb-4">
                      {pkg.availableFrom || pkg.availableUntil ? (
                        <div className="grid grid-cols-1 gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-xs sm:grid-cols-2">
                          <div className="flex items-start gap-2">
                            <CalendarIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[11px] text-muted-foreground">
                                Dibuka
                              </span>
                              <span className="font-medium tabular-nums text-foreground">
                                {pkg.availableFrom
                                  ? formatDateTimeId(pkg.availableFrom)
                                  : "Langsung tersedia"}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-start gap-2">
                            <CalendarClockIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[11px] text-muted-foreground">
                                Ditutup
                              </span>
                              <span className="font-medium tabular-nums text-foreground">
                                {pkg.availableUntil
                                  ? formatDateTimeId(pkg.availableUntil)
                                  : "Tanpa batas akhir"}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                          <CalendarIcon className="size-3.5 shrink-0" />
                          <span>Jadwal fleksibel — dapat dikerjakan kapan saja.</span>
                        </div>
                      )}
                    </CardContent>
                    <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                      <span className="text-xs text-muted-foreground">
                        {pkg.questionCount} soal · {formatMinutesLabel(pkg.durationMinutes)}
                        {pkg.attemptScore !== null && ` · Skor: ${pkg.attemptScore}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          render={<Link to={`/tryouts/${pkg.slug}/leaderboard`} />}
                          nativeButton={false}
                        >
                          <TrophyIcon data-icon="inline-start" />
                          Ranking
                        </Button>
                        {pkg.attemptStatus === "in_progress" && pkg.attemptId ? (
                          <Button
                            size="sm"
                            render={<Link to={`/exam/${pkg.attemptId}`} />}
                            nativeButton={false}
                          >
                            Lanjutkan
                          </Button>
                        ) : pkg.attemptId ? (
                          <Button
                            size="sm"
                            render={<Link to={`/results/${pkg.attemptId}`} />}
                            nativeButton={false}
                          >
                            Lihat Hasil
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            render={<Link to={`/tryouts/${pkg.slug}`} />}
                            nativeButton={false}
                          >
                            Buka Detail
                          </Button>
                        )}
                      </div>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <h2 className="text-lg font-semibold tracking-tight">Tren Skor Terakhir</h2>
          <Card className="flex-1">
            <CardHeader>
              <CardTitle className="text-base">Komposisi TWK · TIU · TKP</CardTitle>
              <CardDescription>
                Pantau perkembangan tiap subtes dari 6 sesi terakhir Anda.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chartData.length === 0 ? (
                <div className="flex h-56 items-center justify-center rounded-lg border border-dashed text-center text-sm text-muted-foreground p-6">
                  Selesaikan minimal 1 Tryout atau Latihan untuk melihat grafik perkembangan skor Anda.
                </div>
              ) : (
                <ChartContainer config={scoreChartConfig} className="h-56 w-full">
                  <BarChart data={chartData} accessibilityLayer>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} width={36} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="twk" stackId="a" fill="var(--color-twk)" radius={[0, 0, 4, 4]} />
                    <Bar dataKey="tiu" stackId="a" fill="var(--color-tiu)" />
                    <Bar dataKey="tkp" stackId="a" fill="var(--color-tkp)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
