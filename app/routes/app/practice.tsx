import { useMemo, useState } from "react";
import { Link } from "react-router";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Route } from "./+types/practice";
import { userContext } from "~/context.server";
import { db } from "~/db";
import {
  examAttempts,
  examPackages,
  packageQuestions,
  questions,
} from "~/db/schema";
import {
  QUESTION_CATEGORIES,
  formatDateTimeId,
  formatMinutesLabel,
  formatRelativeRemainingId,
  type QuestionCategory,
} from "~/lib/cpns-rules";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  BookOpenCheckIcon,
  CalendarClockIcon,
  ClockIcon,
  HistoryIcon,
  PlayIcon,
  RefreshCwIcon,
} from "lucide-react";

type PracticeFilter = "ALL" | "MIXED" | QuestionCategory;

export function meta(): Route.MetaDescriptors {
  return [{ title: "Paket Latihan Soal — Falah ASN" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const now = new Date();
  const nowMs = now.getTime();

  const packageRows = await db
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
    })
    .from(examPackages)
    .where(
      and(eq(examPackages.status, "published"), eq(examPackages.mode, "practice")),
    )
    .orderBy(desc(examPackages.createdAt));

  if (packageRows.length === 0) {
    return {
      serverNow: now.toISOString(),
      packages: [],
    };
  }

  const packageIds = packageRows.map((p) => p.id);

  const [countRows, attemptRows] = await Promise.all([
    db
      .select({
        packageId: packageQuestions.packageId,
        category: questions.category,
        count: sql<number>`count(*)::int`,
      })
      .from(packageQuestions)
      .innerJoin(questions, eq(questions.id, packageQuestions.questionId))
      .where(
        and(
          inArray(packageQuestions.packageId, packageIds),
          eq(questions.isActive, true),
        ),
      )
      .groupBy(packageQuestions.packageId, questions.category),
    db
      .select({
        id: examAttempts.id,
        packageId: examAttempts.packageId,
        status: examAttempts.status,
        endsAt: examAttempts.endsAt,
        submittedAt: examAttempts.submittedAt,
        createdAt: examAttempts.createdAt,
        totalScore: examAttempts.totalScore,
      })
      .from(examAttempts)
      .where(
        and(
          eq(examAttempts.userId, user.id),
          eq(examAttempts.mode, "practice"),
          inArray(examAttempts.packageId, packageIds),
        ),
      )
      .orderBy(desc(examAttempts.createdAt)),
  ]);

  const countsByPackage = new Map<string, Record<QuestionCategory, number>>();
  for (const row of countRows) {
    const current = countsByPackage.get(row.packageId) ?? { TWK: 0, TIU: 0, TKP: 0 };
    current[row.category] = row.count;
    countsByPackage.set(row.packageId, current);
  }

  const attemptsByPackage = new Map<string, typeof attemptRows>();
  for (const row of attemptRows) {
    if (!row.packageId) continue;
    const list = attemptsByPackage.get(row.packageId);
    if (list) list.push(row);
    else attemptsByPackage.set(row.packageId, [row]);
  }

  return {
    serverNow: now.toISOString(),
    packages: packageRows.map((pkg) => {
      const catCounts = countsByPackage.get(pkg.id) ?? { TWK: 0, TIU: 0, TKP: 0 };
      const total = catCounts.TWK + catCounts.TIU + catCounts.TKP;
      const pkgAttempts = attemptsByPackage.get(pkg.id) ?? [];

      const activeAttempt = pkgAttempts.find(
        (a) => a.status === "in_progress" && a.endsAt.getTime() > nowMs,
      );
      const completedAttempts = pkgAttempts
        .filter((a) => a.status !== "in_progress")
        .sort(
          (a, b) =>
            (b.submittedAt?.getTime() ?? b.createdAt.getTime()) -
            (a.submittedAt?.getTime() ?? a.createdAt.getTime()),
        );
      const bestScore =
        completedAttempts.length > 0
          ? Math.max(...completedAttempts.map((a) => a.totalScore))
          : null;
      const lastAttempt = completedAttempts[0] ?? null;

      return {
        id: pkg.id,
        slug: pkg.slug,
        title: pkg.title,
        description: pkg.description,
        durationMinutes: pkg.durationMinutes,
        twkPassingGrade: pkg.twkPassingGrade,
        tiuPassingGrade: pkg.tiuPassingGrade,
        tkpPassingGrade: pkg.tkpPassingGrade,
        availableFrom: pkg.availableFrom?.toISOString() ?? null,
        availableUntil: pkg.availableUntil?.toISOString() ?? null,
        enableAntiCheat: pkg.enableAntiCheat,
        counts: {
          ...catCounts,
          total,
        },
        activeAttemptId: activeAttempt?.id ?? null,
        completedCount: completedAttempts.length,
        bestScore,
        lastAttemptId: lastAttempt?.id ?? null,
        lastSubmittedAt: lastAttempt?.submittedAt?.toISOString() ?? null,
      };
    }),
  };
}

function matchesFilter(
  counts: Record<QuestionCategory, number>,
  filter: PracticeFilter,
): boolean {
  if (filter === "ALL") return true;
  if (filter === "MIXED") {
    return QUESTION_CATEGORIES.filter((cat) => counts[cat] > 0).length > 1;
  }
  return counts[filter] > 0;
}

export default function PracticePage({ loaderData }: Route.ComponentProps) {
  const { serverNow, packages } = loaderData;
  const nowDate = useMemo(() => new Date(serverNow), [serverNow]);
  const [filter, setFilter] = useState<PracticeFilter>("ALL");

  const filterCounts = useMemo(() => {
    const map: Record<PracticeFilter, number> = {
      ALL: packages.length,
      MIXED: 0,
      TWK: 0,
      TIU: 0,
      TKP: 0,
    };
    for (const pkg of packages) {
      if (matchesFilter(pkg.counts, "MIXED")) map.MIXED += 1;
      for (const cat of QUESTION_CATEGORIES) {
        if (pkg.counts[cat] > 0) map[cat] += 1;
      }
    }
    return map;
  }, [packages]);

  const filteredPackages = useMemo(
    () => packages.filter((pkg) => matchesFilter(pkg.counts, filter)),
    [packages, filter],
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Badge
          variant="outline"
          className="w-fit gap-1.5 border-info/30 bg-info/10 text-info"
        >
          <BookOpenCheckIcon />
          Mode Latihan · Boleh Diulang · Pembahasan Langsung
        </Badge>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Paket Latihan Soal
        </h1>
        <p className="text-sm text-muted-foreground">
          Pilih paket latihan kurasi admin sesuai fokus belajarmu. Hasil latihan tidak masuk leaderboard dan boleh diulang berkali-kali dengan pembahasan langsung.
        </p>
      </div>

      {packages.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            variant="outline"
            spacing={2}
            value={[filter]}
            onValueChange={(vals) => {
              const next = (vals[0] as PracticeFilter | undefined) ?? "ALL";
              setFilter(next);
            }}
            className="flex-wrap"
            aria-label="Filter kategori paket latihan"
          >
            <ToggleGroupItem value="ALL" className="tabular-nums">
              Semua ({filterCounts.ALL})
            </ToggleGroupItem>
            <ToggleGroupItem value="MIXED" className="tabular-nums">
              Campuran ({filterCounts.MIXED})
            </ToggleGroupItem>
            <ToggleGroupItem value="TWK" className="tabular-nums">
              TWK ({filterCounts.TWK})
            </ToggleGroupItem>
            <ToggleGroupItem value="TIU" className="tabular-nums">
              TIU ({filterCounts.TIU})
            </ToggleGroupItem>
            <ToggleGroupItem value="TKP" className="tabular-nums">
              TKP ({filterCounts.TKP})
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}

      {packages.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenCheckIcon />
            </EmptyMedia>
            <EmptyTitle>Belum Ada Paket Latihan Dipublikasikan</EmptyTitle>
            <EmptyDescription>
              Admin belum menerbitkan paket latihan soal. Silakan cek kembali nanti atau coba simulasi Tryout SKD.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" render={<Link to="/tryouts" />} nativeButton={false}>
              Lihat Tryout SKD
            </Button>
          </EmptyContent>
        </Empty>
      ) : filteredPackages.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenCheckIcon />
            </EmptyMedia>
            <EmptyTitle>Tidak Ada Paket pada Kategori Ini</EmptyTitle>
            <EmptyDescription>
              Belum ada paket latihan yang memuat soal kategori terpilih. Coba tampilkan semua paket.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => setFilter("ALL")}>
              Tampilkan Semua Paket
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredPackages.map((pkg) => {
            const fromMs = pkg.availableFrom
              ? new Date(pkg.availableFrom).getTime()
              : null;
            const untilMs = pkg.availableUntil
              ? new Date(pkg.availableUntil).getTime()
              : null;
            const notStarted = fromMs !== null && nowDate.getTime() < fromMs;
            const ended = untilMs !== null && nowDate.getTime() >= untilMs;

            const activeCategories = QUESTION_CATEGORIES.filter(
              (cat) => pkg.counts[cat] > 0,
            );
            const pgTargets = (
              [
                { code: "TWK" as const, pg: pkg.twkPassingGrade },
                { code: "TIU" as const, pg: pkg.tiuPassingGrade },
                { code: "TKP" as const, pg: pkg.tkpPassingGrade },
              ] as const
            ).filter((item) => item.pg > 0);

            const scheduleLabel =
              !pkg.availableFrom && !pkg.availableUntil
                ? "Akses Fleksibel"
                : notStarted && pkg.availableFrom
                  ? `Dibuka ${formatDateTimeId(pkg.availableFrom)}`
                  : ended && pkg.availableUntil
                    ? `Berakhir ${formatDateTimeId(pkg.availableUntil)}`
                    : pkg.availableUntil
                      ? `Tutup ${formatRelativeRemainingId(pkg.availableUntil, nowDate)}`
                      : `Dibuka sejak ${formatDateTimeId(pkg.availableFrom)}`;

            return (
              <Card key={pkg.id} className="border-l-4 border-l-info">
                <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-info/10 text-info">
                      <BookOpenCheckIcon className="size-5" />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/practice/${pkg.slug}`}
                          className="text-base font-semibold tracking-tight hover:text-info hover:underline sm:text-lg"
                        >
                          {pkg.title}
                        </Link>
                        {pkg.activeAttemptId ? (
                          <Badge
                            variant="outline"
                            className="border-info/30 bg-info/10 text-info"
                          >
                            Sedang Berjalan
                          </Badge>
                        ) : ended ? (
                          <Badge variant="destructive">Periode Berakhir</Badge>
                        ) : notStarted ? (
                          <Badge variant="outline">Akan Datang</Badge>
                        ) : pkg.completedCount > 0 ? (
                          <Badge variant="secondary" className="tabular-nums">
                            Selesai {pkg.completedCount}x
                          </Badge>
                        ) : null}
                      </div>

                      <p className="line-clamp-2 text-sm text-muted-foreground">
                        {pkg.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeCategories.map((cat) => (
                            <Badge
                              key={cat}
                              variant="outline"
                              className="border-info/25 bg-info/5 text-info tabular-nums"
                            >
                              {cat} {pkg.counts[cat]}
                            </Badge>
                          ))}
                        </div>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <ClockIcon className="size-3.5" />
                          {pkg.counts.total} soal ·{" "}
                          {formatMinutesLabel(pkg.durationMinutes)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarClockIcon className="size-3.5" />
                          {scheduleLabel}
                        </span>
                        {pgTargets.length > 0 && (
                          <span className="tabular-nums">
                            Target PG:{" "}
                            {pgTargets
                              .map((item) => `${item.code} ≥ ${item.pg}`)
                              .join(" · ")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 border-t pt-4 lg:w-64 lg:shrink-0 lg:items-end lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                    <div className="flex flex-col gap-1 text-xs lg:items-end lg:text-right">
                      {pkg.completedCount > 0 ? (
                        <>
                          <span className="font-medium text-foreground tabular-nums">
                            Dikerjakan {pkg.completedCount}x · Skor terbaik{" "}
                            {pkg.bestScore ?? 0}
                          </span>
                          {pkg.lastAttemptId && (
                            <Link
                              to={`/results/${pkg.lastAttemptId}`}
                              className="inline-flex items-center gap-1 text-info underline-offset-4 hover:underline"
                            >
                              <HistoryIcon className="size-3" />
                              Hasil terakhir
                              {pkg.lastSubmittedAt
                                ? ` · ${formatDateTimeId(pkg.lastSubmittedAt)}`
                                : ""}
                            </Link>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">Belum dicoba</span>
                      )}
                    </div>

                    {pkg.activeAttemptId ? (
                      <Button
                        className="w-full lg:w-auto"
                        render={<Link to={`/exam/${pkg.activeAttemptId}`} />}
                        nativeButton={false}
                      >
                        <PlayIcon data-icon="inline-start" />
                        Lanjutkan Sesi
                      </Button>
                    ) : notStarted || ended ? (
                      <Button
                        variant="outline"
                        className="w-full lg:w-auto"
                        render={<Link to={`/practice/${pkg.slug}`} />}
                        nativeButton={false}
                      >
                        Lihat Detail
                      </Button>
                    ) : pkg.completedCount > 0 ? (
                      <Button
                        className="w-full lg:w-auto"
                        render={<Link to={`/practice/${pkg.slug}`} />}
                        nativeButton={false}
                      >
                        <RefreshCwIcon data-icon="inline-start" />
                        Latihan Lagi
                      </Button>
                    ) : (
                      <Button
                        className="w-full lg:w-auto"
                        render={<Link to={`/practice/${pkg.slug}`} />}
                        nativeButton={false}
                      >
                        <PlayIcon data-icon="inline-start" />
                        Mulai Latihan
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
