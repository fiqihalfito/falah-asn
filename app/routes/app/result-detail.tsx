import { useState } from "react";
import { data, Link, redirect } from "react-router";
import { eq, inArray } from "drizzle-orm";
import type { Route } from "./+types/result-detail";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { attemptAnswers, examAttempts, examPackages, questions } from "~/db/schema";
import { getLeaderboardForPackage } from "~/lib/exam-engine.server";
import {
  SPECIAL_PASSING_GRADES,
  canRevealExplanation,
  formatDateTimeId,
  formatDurationId,
  type QuestionCategory,
} from "~/lib/cpns-rules";
import { MathContent } from "~/components/math-content";
import { SafeSvg } from "~/components/safe-svg";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  ArrowLeftIcon,
  AwardIcon,
  CheckCircle2Icon,
  LockIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  TrophyIcon,
  XCircleIcon,
} from "lucide-react";
import { cn } from "cn";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `Hasil ${loaderData?.attempt.title ?? "Ujian"} — Falah ASN` }];
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const attemptId = params.attemptId!;

  const attempt = await db.query.examAttempts.findFirst({
    where: { id: attemptId },
  });

  if (!attempt) {
    throw data("Hasil ujian tidak ditemukan.", { status: 404 });
  }
  if (attempt.userId !== user.id && user.role !== "admin") {
    throw data("Anda tidak berhak melihat hasil ujian ini.", { status: 403 });
  }
  if (attempt.status === "in_progress") {
    throw redirect(`/exam/${attempt.id}`);
  }

  const pkg = attempt.packageId
    ? await db.query.examPackages.findFirst({ where: { id: attempt.packageId } })
    : null;

  const reveal = canRevealExplanation({
    mode: attempt.mode,
    status: attempt.status,
    revealPolicy: pkg?.revealExplanationPolicy ?? "after_submit",
    availableUntil: pkg?.availableUntil ?? null,
  });

  const questionIds = attempt.questionSnapshot.map((s) => s.questionId);
  const [qRows, ansRows, leaderboard] = await Promise.all([
    questionIds.length > 0
      ? db.select().from(questions).where(inArray(questions.id, questionIds))
      : Promise.resolve([]),
    db
      .select()
      .from(attemptAnswers)
      .where(eq(attemptAnswers.attemptId, attempt.id)),
    attempt.packageId && attempt.mode === "tryout_skd"
      ? getLeaderboardForPackage(attempt.packageId)
      : Promise.resolve([]),
  ]);

  const qMap = new Map(qRows.map((q) => [q.id, q]));
  const aMap = new Map(ansRows.map((a) => [a.questionId, a]));

  const subtopicStatsMap = new Map<
    string,
    { category: QuestionCategory; subtopic: string; earned: number; max: number; count: number }
  >();

  const reviews = attempt.questionSnapshot
    .sort((a, b) => a.order - b.order)
    .map((slot) => {
      const q = qMap.get(slot.questionId);
      if (!q) return null;
      const ans = aMap.get(q.id);
      const maxScore = Math.max(...q.options.map((o) => o.score), 0);
      const earned = ans?.earnedScore ?? 0;

      const stKey = `${q.category}::${q.subtopic}`;
      const existingSt = subtopicStatsMap.get(stKey) ?? {
        category: q.category,
        subtopic: q.subtopic,
        earned: 0,
        max: 0,
        count: 0,
      };
      existingSt.earned += earned;
      existingSt.max += maxScore;
      existingSt.count += 1;
      subtopicStatsMap.set(stKey, existingSt);

      return {
        order: slot.order,
        id: q.id,
        category: q.category,
        subtopic: q.subtopic,
        stem: q.stem,
        stemSvg: q.stemSvg,
        stemImageUrl: q.stemImageUrl,
        options: reveal.allowed ? q.options : [],
        explanation: reveal.allowed ? q.explanation : "",
        explanationSvg: reveal.allowed ? q.explanationSvg : null,
        selectedOptionKey: ans?.selectedOptionKey ?? null,
        isDoubtful: ans?.isDoubtful ?? false,
        earnedScore: earned,
        maxScore,
        isFullScore: earned === maxScore && maxScore > 0,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const myRank = leaderboard.find((l) => l.attemptId === attempt.id)?.rank ?? null;

  const durationSeconds =
    attempt.submittedAt && attempt.startedAt
      ? Math.max(0, Math.round((attempt.submittedAt.getTime() - attempt.startedAt.getTime()) / 1000))
      : 0;

  return {
    userId: user.id,
    attempt: {
      id: attempt.id,
      title: attempt.title,
      mode: attempt.mode,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      cutoffTruncated: attempt.cutoffTruncated,
      twkScore: attempt.twkScore,
      tiuScore: attempt.tiuScore,
      tkpScore: attempt.tkpScore,
      totalScore: attempt.totalScore,
      twkPassingGrade: attempt.twkPassingGrade,
      tiuPassingGrade: attempt.tiuPassingGrade,
      tkpPassingGrade: attempt.tkpPassingGrade,
      passedAll: attempt.passedAll,
      tabSwitchCount: attempt.tabSwitchCount,
      flaggedCheat: attempt.flaggedCheat,
      maxTabSwitches: attempt.maxTabSwitches,
      durationSeconds,
    },
    packageSlug: pkg?.slug ?? null,
    reveal,
    reviews,
    subtopicStats: Array.from(subtopicStatsMap.values()),
    myRank,
    totalParticipants: leaderboard.length,
    leaderboard: leaderboard.slice(0, 20).map((l) => ({
      ...l,
      submittedAt: l.submittedAt?.toISOString() ?? null,
      startedAt: l.startedAt.toISOString(),
    })),
    maxByCategory: {
      TWK: reviews.filter((r) => r.category === "TWK").reduce((a, b) => a + b.maxScore, 0),
      TIU: reviews.filter((r) => r.category === "TIU").reduce((a, b) => a + b.maxScore, 0),
      TKP: reviews.filter((r) => r.category === "TKP").reduce((a, b) => a + b.maxScore, 0),
    },
  };
}

export default function ResultDetailPage({ loaderData }: Route.ComponentProps) {
  const {
    userId,
    attempt,
    packageSlug,
    reveal,
    reviews,
    subtopicStats,
    myRank,
    totalParticipants,
    leaderboard,
    maxByCategory,
  } = loaderData;

  const [reviewCat, setReviewCat] = useState<"ALL" | QuestionCategory>("ALL");
  const [reviewOnlyWrong, setReviewOnlyWrong] = useState(false);

  const filteredReviews = reviews.filter((r) => {
    if (reviewCat !== "ALL" && r.category !== reviewCat) return false;
    if (reviewOnlyWrong && r.isFullScore) return false;
    return true;
  });

  const totalMax = maxByCategory.TWK + maxByCategory.TIU + maxByCategory.TKP;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link to="/history" />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          Riwayat Ujian
        </Button>
        <div className="flex items-center gap-2">
          {attempt.mode === "tryout_skd" && packageSlug && (
            <Button
              variant="outline"
              size="sm"
              render={<Link to={`/tryouts/${packageSlug}/leaderboard`} />}
              nativeButton={false}
            >
              <TrophyIcon data-icon="inline-start" />
              Leaderboard Lengkap
            </Button>
          )}
          {attempt.mode === "practice" && (
            <Button
              size="sm"
              render={<Link to={packageSlug ? `/practice/${packageSlug}` : "/practice"} />}
              nativeButton={false}
            >
              <RefreshCwIcon data-icon="inline-start" />
              Latihan Lagi
            </Button>
          )}
        </div>
      </div>

      {/* Hero summary */}
      <Card
        className={cn(
          "overflow-hidden",
          attempt.mode === "tryout_skd" &&
            (attempt.passedAll ? "border-success/40" : "border-destructive/30"),
        )}
      >
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={attempt.mode === "tryout_skd" ? "default" : "outline"}
                className={
                  attempt.mode === "practice"
                    ? "border-info/30 bg-info/10 text-info"
                    : undefined
                }
              >
                {attempt.mode === "tryout_skd" ? "Tryout SKD" : "Latihan Soal"}
              </Badge>
              {attempt.mode === "tryout_skd" &&
                (attempt.passedAll ? (
                  <Badge className="bg-success text-success-foreground gap-1">
                    <CheckCircle2Icon className="size-3" />
                    LULUS PASSING GRADE
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1">
                    <XCircleIcon className="size-3" />
                    BELUM LULUS PASSING GRADE
                  </Badge>
                ))}
              {attempt.status === "expired" && (
                <Badge variant="outline">Auto-submit saat waktu habis</Badge>
              )}
              {attempt.cutoffTruncated && (
                <Badge variant="outline" className="border-warning bg-warning/20 text-warning-ink">
                  Waktu terpotong akhir periode
                </Badge>
              )}
            </div>
            <CardTitle className="text-2xl sm:text-3xl">{attempt.title}</CardTitle>
            <CardDescription>
              Selesai pada {formatDateTimeId(attempt.submittedAt)} · Durasi{" "}
              <span className="tabular-nums">{formatDurationId(attempt.durationSeconds)}</span>
            </CardDescription>
          </div>

          <div className="flex items-center gap-6 rounded-xl border bg-muted/40 px-5 py-4">
            <div className="text-center">
              <div className="text-xs font-medium text-muted-foreground">Total Skor</div>
              <div className="text-3xl font-bold tabular-nums text-primary">
                {attempt.totalScore}
              </div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                dari {totalMax}
              </div>
            </div>
            {myRank !== null && (
              <div className="border-l pl-6 text-center">
                <div className="text-xs font-medium text-muted-foreground">Peringkat</div>
                <div className="text-3xl font-bold tabular-nums">#{myRank}</div>
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  dari {totalParticipants} peserta
                </div>
              </div>
            )}
          </div>
        </CardHeader>

        {(() => {
          const breakdownItems = [
            {
              code: "TWK",
              score: attempt.twkScore,
              pg: attempt.twkPassingGrade,
              max: maxByCategory.TWK,
            },
            {
              code: "TIU",
              score: attempt.tiuScore,
              pg: attempt.tiuPassingGrade,
              max: maxByCategory.TIU,
            },
            {
              code: "TKP",
              score: attempt.tkpScore,
              pg: attempt.tkpPassingGrade,
              max: maxByCategory.TKP,
            },
          ].filter((s) => (attempt.mode === "practice" ? s.max > 0 : true));

          return (
            <CardContent
              className={cn(
                "grid grid-cols-1 gap-4 border-t pt-5",
                breakdownItems.length === 2 && "md:grid-cols-2",
                breakdownItems.length >= 3 && "md:grid-cols-3",
              )}
            >
              {breakdownItems.map((s) => {
                const passed = attempt.mode === "practice" ? true : s.score >= s.pg;
                const pct = s.max > 0 ? Math.min(100, Math.round((s.score / s.max) * 100)) : 0;
                return (
                  <div key={s.code} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{s.code}</span>
                      {attempt.mode === "tryout_skd" && (
                        <Badge
                          variant={passed ? "secondary" : "destructive"}
                          className={passed ? "bg-success/15 text-success" : undefined}
                        >
                          {passed ? "Lulus" : "Belum Lulus"}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-2xl font-bold tabular-nums">{s.score}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {attempt.mode === "tryout_skd" ? `PG ${s.pg} · ` : ""}Maks {s.max}
                      </span>
                    </div>
                    <Progress value={pct} />
                  </div>
                );
              })}
            </CardContent>
          );
        })()}
      </Card>

      {attempt.flaggedCheat && (
        <Alert className="border-warning bg-warning/15">
          <ShieldAlertIcon className="text-warning-ink" />
          <AlertTitle>Catatan Aktivitas Layar ({attempt.tabSwitchCount}x berpindah tab)</AlertTitle>
          <AlertDescription>
            Sesi Anda tetap dinilai normal dan masuk peringkat. Catatan ini ditampilkan sebagai pengingat agar saat ujian CAT asli Anda tetap fokus di jendela ujian.
          </AlertDescription>
        </Alert>
      )}

      {/* Tabs: Analisis, Pembahasan, Leaderboard */}
      <Tabs defaultValue="review">
        <TabsList>
          <TabsTrigger value="review">Pembahasan ({reviews.length})</TabsTrigger>
          <TabsTrigger value="analysis">Analisis Subtopik</TabsTrigger>
          {attempt.mode === "tryout_skd" && (
            <TabsTrigger value="leaderboard">Leaderboard ({totalParticipants})</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="review" className="mt-4 flex flex-col gap-4">
          {!reveal.allowed ? (
            <Card>
              <CardHeader className="items-center py-10 text-center">
                <div className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <LockIcon className="size-6" />
                </div>
                <CardTitle className="pt-2">Pembahasan Belum Dibuka</CardTitle>
                <CardDescription className="max-w-md">{reveal.reason}</CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(["ALL", "TWK", "TIU", "TKP"] as const).map((cat) => (
                    <Button
                      key={cat}
                      size="sm"
                      variant={reviewCat === cat ? "default" : "outline"}
                      onClick={() => setReviewCat(cat)}
                    >
                      {cat === "ALL" ? "Semua" : cat}
                    </Button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant={reviewOnlyWrong ? "secondary" : "outline"}
                  onClick={() => setReviewOnlyWrong((v) => !v)}
                >
                  {reviewOnlyWrong ? "Tampilkan Semua Soal" : "Hanya Belum Skor Penuh"}
                </Button>
              </div>

              <div className="flex flex-col gap-4">
                {filteredReviews.map((item) => (
                  <Card key={item.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="tabular-nums">
                            No. {item.order}
                          </Badge>
                          <Badge variant="secondary">{item.category}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {item.subtopic}
                          </span>
                          {item.isDoubtful && (
                            <Badge
                              variant="outline"
                              className="border-warning bg-warning/20 text-warning-ink"
                            >
                              Tadi Ragu-ragu
                            </Badge>
                          )}
                        </div>
                        <Badge
                          className={
                            item.isFullScore
                              ? "bg-success text-success-foreground tabular-nums"
                              : item.earnedScore > 0
                                ? "bg-warning text-warning-foreground tabular-nums"
                                : "bg-destructive text-destructive-foreground tabular-nums"
                          }
                        >
                          Skor {item.earnedScore} / {item.maxScore}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <div className="w-full">
                        <MathContent content={item.stem} />
                      </div>
                      {item.stemSvg && (
                        <div className="flex justify-center rounded-lg border bg-background p-4">
                          <SafeSvg svg={item.stemSvg} className="max-w-lg" />
                        </div>
                      )}

                      <div className="flex flex-col gap-2">
                        {item.options.map((opt) => {
                          const isUserPick = item.selectedOptionKey === opt.key;
                          const isBest = opt.score === item.maxScore && opt.score > 0;
                          return (
                            <div
                              key={opt.key}
                              className={cn(
                                "flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3 text-sm",
                                isBest
                                  ? "border-success/50 bg-success/10"
                                  : isUserPick
                                    ? "border-destructive/50 bg-destructive/10"
                                    : "bg-background",
                              )}
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-3">
                                <span className="flex size-6 shrink-0 items-center justify-center rounded border bg-card text-xs font-semibold">
                                  {opt.key}
                                </span>
                                <div className="flex min-w-0 flex-1 flex-col gap-2">
                                  {opt.svg && (
                                    <SafeSvg svg={opt.svg} className="w-fit max-w-28" />
                                  )}
                                  <MathContent content={opt.text} inline />
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {isUserPick && (
                                  <Badge variant="outline">Jawaban Anda</Badge>
                                )}
                                <Badge
                                  variant={isBest ? "default" : "secondary"}
                                  className={
                                    isBest
                                      ? "bg-success text-success-foreground tabular-nums"
                                      : "tabular-nums"
                                  }
                                >
                                  +{opt.score}
                                </Badge>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="rounded-xl border border-primary/20 bg-accent/40 p-4 text-sm">
                        <p className="mb-1.5 font-semibold text-accent-foreground">
                          Pembahasan
                        </p>
                        <MathContent content={item.explanation} />
                        {item.explanationSvg && (
                          <div className="mt-3 flex justify-center rounded-lg border bg-background p-3">
                            <SafeSvg svg={item.explanationSvg} className="max-w-md" />
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="analysis" className="mt-4 flex flex-col gap-4">
          {attempt.mode === "tryout_skd" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Referensi Pembanding Jalur CPNS (Skala Standar)
                </CardTitle>
                <CardDescription>
                  Menunjukkan kecukupan skor Anda jika dibandingkan ambang batas Umum maupun Khusus KepmenPANRB.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {SPECIAL_PASSING_GRADES.map((sp) => {
                  const ok = sp.check(attempt.twkScore, attempt.tiuScore, attempt.tkpScore);
                  return (
                    <div key={sp.id} className="flex flex-col gap-1 rounded-xl border p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{sp.label}</span>
                        <AwardIcon
                          className={cn(
                            "size-4",
                            ok ? "text-success" : "text-muted-foreground",
                          )}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground">{sp.description}</span>
                      <span className="pt-1 text-xs font-medium">
                        {ok ? "Memenuhi batas referensi" : "Di bawah batas referensi"}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Akurasi per Subtopik</CardTitle>
              <CardDescription>
                Gunakan daftar ini untuk memprioritaskan materi pada Paket Latihan berikutnya.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {subtopicStats.map((st) => {
                const pct = st.max > 0 ? Math.round((st.earned / st.max) * 100) : 0;
                return (
                  <div
                    key={`${st.category}-${st.subtopic}`}
                    className="flex flex-col gap-1.5 rounded-lg border p-3"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{st.category}</Badge>
                        <span className="font-medium">{st.subtopic}</span>
                        <span className="text-xs text-muted-foreground">
                          ({st.count} soal)
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums">
                        {st.earned}/{st.max} ({pct}%)
                      </span>
                    </div>
                    <Progress value={pct} />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {attempt.mode === "tryout_skd" && (
          <TabsContent value="leaderboard" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">20 Besar Peringkat Sementara</CardTitle>
                <CardDescription>
                  Urutan resmi: Lulus PG → Total → TKP → TIU → TWK → Waktu Selesai.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16 text-center">#</TableHead>
                      <TableHead>Peserta</TableHead>
                      <TableHead className="text-right">TWK</TableHead>
                      <TableHead className="text-right">TIU</TableHead>
                      <TableHead className="text-right">TKP</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leaderboard.map((row) => (
                      <TableRow
                        key={row.attemptId}
                        className={row.userId === userId ? "bg-accent/50 font-medium" : undefined}
                      >
                        <TableCell className="text-center font-semibold tabular-nums">
                          {row.rank}
                        </TableCell>
                        <TableCell>
                          {row.userName}
                          {row.userId === userId && (
                            <Badge variant="outline" className="ml-2">
                              Anda
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{row.twkScore}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.tiuScore}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.tkpScore}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {row.totalScore}
                        </TableCell>
                        <TableCell>
                          {row.passedAll ? (
                            <Badge className="bg-success text-success-foreground">
                              Lulus PG
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Belum Lulus</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
