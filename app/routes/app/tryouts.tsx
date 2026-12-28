import { Link } from "react-router";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Route } from "./+types/tryouts";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examAttempts, examPackages, packageQuestions } from "~/db/schema";
import {
  REVEAL_POLICY_LABELS,
  formatDateTimeId,
  formatMinutesLabel,
  formatRelativeRemainingId,
} from "~/lib/cpns-rules";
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  CalendarClockIcon,
  ClipboardListIcon,
  ClockIcon,
  ShieldCheckIcon,
  TrophyIcon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Daftar Tryout SKD — Falah ASN" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const now = new Date();

  const [packages, myAttempts] = await Promise.all([
    db
      .select({
        id: examPackages.id,
        slug: examPackages.slug,
        title: examPackages.title,
        description: examPackages.description,
        durationMinutes: examPackages.durationMinutes,
        twkPassingGrade: examPackages.twkPassingGrade,
        tiuPassingGrade: examPackages.tiuPassingGrade,
        tkpPassingGrade: examPackages.tkpPassingGrade,
        availableFrom: examPackages.availableFrom,
        availableUntil: examPackages.availableUntil,
        enableAntiCheat: examPackages.enableAntiCheat,
        revealExplanationPolicy: examPackages.revealExplanationPolicy,
        questionCount: sql<number>`count(${packageQuestions.questionId})::int`,
      })
      .from(examPackages)
      .leftJoin(packageQuestions, eq(packageQuestions.packageId, examPackages.id))
      .where(and(eq(examPackages.status, "published"), eq(examPackages.mode, "tryout_skd")))
      .groupBy(examPackages.id)
      .orderBy(desc(examPackages.createdAt)),
    db
      .select({
        id: examAttempts.id,
        packageId: examAttempts.packageId,
        status: examAttempts.status,
        totalScore: examAttempts.totalScore,
        passedAll: examAttempts.passedAll,
      })
      .from(examAttempts)
      .where(and(eq(examAttempts.userId, user.id), eq(examAttempts.mode, "tryout_skd"))),
  ]);

  const attemptMap = new Map(
    myAttempts.filter((a) => a.packageId).map((a) => [a.packageId!, a]),
  );

  return {
    serverNow: now.toISOString(),
    packages: packages.map((p) => ({
      ...p,
      myAttempt: attemptMap.get(p.id) ?? null,
    })),
  };
}

export default function TryoutsPage({ loaderData }: Route.ComponentProps) {
  const { serverNow, packages } = loaderData;
  const nowDate = new Date(serverNow);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Badge
          variant="outline"
          className="w-fit gap-1.5 border-primary/30 bg-primary/10 text-primary"
        >
          <TrophyIcon />
          Simulasi Resmi CAT BKN · 1x Pengerjaan · Ber-Leaderboard
        </Badge>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Tryout SKD CPNS
        </h1>
        <p className="text-sm text-muted-foreground">
          Setiap paket memiliki periode pengerjaan fleksibel. Peserta hanya dapat mengerjakan 1 kali per periode agar leaderboard adil.
        </p>
      </div>

      {packages.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardListIcon />
            </EmptyMedia>
            <EmptyTitle>Belum Ada Tryout Dipublikasikan</EmptyTitle>
            <EmptyDescription>
              Silakan cek kembali nanti atau gunakan fitur Latihan Soal untuk mengasah kemampuan Anda.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {packages.map((pkg) => {
            const fromMs = pkg.availableFrom ? new Date(pkg.availableFrom).getTime() : null;
            const untilMs = pkg.availableUntil ? new Date(pkg.availableUntil).getTime() : null;
            const notStarted = fromMs !== null && nowDate.getTime() < fromMs;
            const ended = untilMs !== null && nowDate.getTime() >= untilMs;
            const minsLeft =
              untilMs !== null ? Math.floor((untilMs - nowDate.getTime()) / 60000) : null;
            const nearEnd = minsLeft !== null && minsLeft > 0 && minsLeft < pkg.durationMinutes;

            return (
              <Card key={pkg.id} className="flex flex-col border-t-2 border-t-primary">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pkg.myAttempt?.status === "in_progress" ? (
                        <Badge>Sedang Dikerjakan</Badge>
                      ) : pkg.myAttempt ? (
                        <Badge variant="secondary">
                          Selesai · {pkg.myAttempt.passedAll ? "Lulus PG" : "Belum Lulus"}
                        </Badge>
                      ) : ended ? (
                        <Badge variant="destructive">Periode Berakhir</Badge>
                      ) : notStarted ? (
                        <Badge variant="outline">Akan Datang</Badge>
                      ) : nearEnd ? (
                        <Badge variant="outline" className="border-warning bg-warning/20 text-warning-ink">
                          Mepet Akhir Periode
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Tersedia</Badge>
                      )}
                      {pkg.enableAntiCheat && (
                        <Badge variant="outline" className="gap-1">
                          <ShieldCheckIcon className="size-3" />
                          Pantau Tab
                        </Badge>
                      )}
                    </div>
                    {pkg.availableUntil && !ended && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClockIcon className="size-3.5" />
                        {formatRelativeRemainingId(pkg.availableUntil, nowDate)}
                      </span>
                    )}
                  </div>
                  <CardTitle className="pt-2 text-xl">{pkg.title}</CardTitle>
                  <CardDescription>{pkg.description}</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto flex flex-col gap-3 text-sm">
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-center text-xs">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">PG TWK</span>
                      <span className="font-semibold tabular-nums">{pkg.twkPassingGrade}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">PG TIU</span>
                      <span className="font-semibold tabular-nums">{pkg.tiuPassingGrade}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">PG TKP</span>
                      <span className="font-semibold tabular-nums">{pkg.tkpPassingGrade}</span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <ClockIcon className="size-3.5" />
                      {pkg.questionCount} soal · {formatMinutesLabel(pkg.durationMinutes)}
                    </span>
                    {pkg.availableUntil && (
                      <span>Batas akhir: {formatDateTimeId(pkg.availableUntil)}</span>
                    )}
                    <span>
                      Pembahasan: {REVEAL_POLICY_LABELS[pkg.revealExplanationPolicy]}
                    </span>
                  </div>
                </CardContent>
                <CardFooter className="gap-2 border-t pt-4">
                  <Button
                    variant="outline"
                    className="flex-1"
                    render={<Link to={`/tryouts/${pkg.slug}/leaderboard`} />}
                    nativeButton={false}
                  >
                    <TrophyIcon data-icon="inline-start" />
                    Leaderboard
                  </Button>
                  {pkg.myAttempt?.status === "in_progress" ? (
                    <Button
                      className="flex-1"
                      render={<Link to={`/exam/${pkg.myAttempt.id}`} />}
                      nativeButton={false}
                    >
                      Lanjutkan Ujian
                    </Button>
                  ) : pkg.myAttempt ? (
                    <Button
                      className="flex-1"
                      render={<Link to={`/results/${pkg.myAttempt.id}`} />}
                      nativeButton={false}
                    >
                      Lihat Hasil
                    </Button>
                  ) : (
                    <Button
                      className="flex-1"
                      render={<Link to={`/tryouts/${pkg.slug}`} />}
                      nativeButton={false}
                    >
                      Mulai Tryout
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
