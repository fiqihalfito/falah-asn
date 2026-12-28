import { data, Form, Link, redirect, useNavigation } from "react-router";
import { and, desc, eq } from "drizzle-orm";
import type { Route } from "./+types/practice-detail";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examAttempts, packageQuestions, questions } from "~/db/schema";
import { startPracticePackageAttempt } from "~/lib/exam-engine.server";
import {
  formatDateTimeId,
  formatDurationId,
  formatMinutesLabel,
  formatRelativeRemainingId,
  type QuestionCategory,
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
import { Spinner } from "~/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BookOpenCheckIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ClockIcon,
  EyeIcon,
  HistoryIcon,
  PlayIcon,
  RefreshCwIcon,
  RepeatIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { cn } from "cn";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `${loaderData?.pkg.title ?? "Detail Paket Latihan"} — Falah ASN` }];
}

const SUBTEST_META: Record<QuestionCategory, { label: string }> = {
  TWK: { label: "Wawasan Kebangsaan" },
  TIU: { label: "Intelegensia Umum" },
  TKP: { label: "Karakteristik Pribadi" },
};

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const slug = params.slug!;
  const now = new Date();

  const pkg = await db.query.examPackages.findFirst({
    where: { slug, status: "published" },
  });

  if (!pkg) {
    throw data("Paket latihan tidak ditemukan.", { status: 404 });
  }
  if (pkg.mode === "tryout_skd") {
    throw redirect(`/tryouts/${pkg.slug}`);
  }

  const [qRows, attempts] = await Promise.all([
    db
      .select({ category: questions.category })
      .from(packageQuestions)
      .innerJoin(questions, eq(questions.id, packageQuestions.questionId))
      .where(and(eq(packageQuestions.packageId, pkg.id), eq(questions.isActive, true))),
    db
      .select({
        id: examAttempts.id,
        status: examAttempts.status,
        endsAt: examAttempts.endsAt,
        startedAt: examAttempts.startedAt,
        submittedAt: examAttempts.submittedAt,
        twkScore: examAttempts.twkScore,
        tiuScore: examAttempts.tiuScore,
        tkpScore: examAttempts.tkpScore,
        totalScore: examAttempts.totalScore,
      })
      .from(examAttempts)
      .where(
        and(
          eq(examAttempts.userId, user.id),
          eq(examAttempts.packageId, pkg.id),
          eq(examAttempts.mode, "practice"),
        ),
      )
      .orderBy(desc(examAttempts.createdAt)),
  ]);

  const counts = {
    TWK: qRows.filter((q) => q.category === "TWK").length,
    TIU: qRows.filter((q) => q.category === "TIU").length,
    TKP: qRows.filter((q) => q.category === "TKP").length,
    total: qRows.length,
  };

  const activeAttempt = attempts.find(
    (a) => a.status === "in_progress" && a.endsAt.getTime() > now.getTime(),
  );
  const completedAttempts = attempts.filter((a) => a.status !== "in_progress");
  const bestScore =
    completedAttempts.length > 0
      ? Math.max(...completedAttempts.map((a) => a.totalScore))
      : null;

  return {
    serverNow: now.toISOString(),
    pkg: {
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
    },
    counts,
    activeAttemptId: activeAttempt?.id ?? null,
    completedCount: completedAttempts.length,
    bestScore,
    recentAttempts: completedAttempts.slice(0, 5).map((a) => ({
      id: a.id,
      status: a.status,
      twkScore: a.twkScore,
      tiuScore: a.tiuScore,
      tkpScore: a.tkpScore,
      totalScore: a.totalScore,
      submittedAt: a.submittedAt?.toISOString() ?? null,
      durationSeconds:
        a.submittedAt && a.startedAt
          ? Math.max(0, Math.round((a.submittedAt.getTime() - a.startedAt.getTime()) / 1000))
          : 0,
    })),
  };
}

export async function action({ params, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const result = await startPracticePackageAttempt({
    userId: user.id,
    packageSlug: params.slug!,
  });

  if (!result.ok) {
    return data({ error: result.message }, { status: 400 });
  }

  return redirect(`/exam/${result.attemptId}`);
}

export default function PracticeDetailPage({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const {
    serverNow,
    pkg,
    counts,
    activeAttemptId,
    completedCount,
    bestScore,
    recentAttempts,
  } = loaderData;
  const navigation = useNavigation();
  const isStarting = navigation.state === "submitting";
  const nowDate = new Date(serverNow);

  const fromMs = pkg.availableFrom ? new Date(pkg.availableFrom).getTime() : null;
  const untilMs = pkg.availableUntil ? new Date(pkg.availableUntil).getTime() : null;
  const notStarted = fromMs !== null && nowDate.getTime() < fromMs;
  const ended = untilMs !== null && nowDate.getTime() >= untilMs;

  const activeCategories = (
    [
      { code: "TWK" as const, count: counts.TWK, pg: pkg.twkPassingGrade },
      { code: "TIU" as const, count: counts.TIU, pg: pkg.tiuPassingGrade },
      { code: "TKP" as const, count: counts.TKP, pg: pkg.tkpPassingGrade },
    ] satisfies Array<{ code: QuestionCategory; count: number; pg: number }>
  ).filter((c) => c.count > 0);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link to="/practice" />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          Kembali ke Paket Latihan
        </Button>
      </div>

      {actionData?.error && (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>Tidak Dapat Memulai Latihan</AlertTitle>
          <AlertDescription>{actionData.error}</AlertDescription>
        </Alert>
      )}

      <Card className="border-l-4 border-l-info">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="gap-1 border-info/30 bg-info/10 text-info"
            >
              <BookOpenCheckIcon />
              Paket Latihan · Boleh Diulang · Pembahasan Langsung
            </Badge>
            {pkg.enableAntiCheat && (
              <Badge variant="outline" className="gap-1">
                <ShieldCheckIcon />
                Pantau Tab Aktif
              </Badge>
            )}
          </div>
          <CardTitle className="pt-2 text-2xl sm:text-3xl">{pkg.title}</CardTitle>
          <CardDescription className="text-base">{pkg.description}</CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-6">
          {/* Komposisi Soal (hanya kategori dengan jumlah > 0) */}
          {activeCategories.length > 0 && (
            <div
              className={cn(
                "grid grid-cols-1 gap-3",
                activeCategories.length === 2 && "sm:grid-cols-2",
                activeCategories.length >= 3 && "sm:grid-cols-3",
              )}
            >
              {activeCategories.map((c) => (
                <div
                  key={c.code}
                  className="flex flex-col gap-1 rounded-xl border border-info/20 bg-info/5 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant="outline"
                      className="border-info/30 bg-background text-info"
                    >
                      {c.code}
                    </Badge>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      {c.count} soal
                    </span>
                  </div>
                  <span className="text-sm font-medium">{SUBTEST_META[c.code].label}</span>
                  {c.pg > 0 && (
                    <span className="text-xs text-muted-foreground">
                      Target PG: <strong className="tabular-nums text-foreground">{c.pg}</strong>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Informasi Teknis */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border p-4 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <ClockIcon className="mt-0.5 size-4 shrink-0 text-info" />
              <div className="flex flex-col">
                <span className="font-medium">Durasi &amp; Jumlah Soal</span>
                <span className="text-muted-foreground">
                  {formatMinutesLabel(pkg.durationMinutes)} ({counts.total} soal total)
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CalendarClockIcon className="mt-0.5 size-4 shrink-0 text-info" />
              <div className="flex flex-col">
                <span className="font-medium">Periode Tersedia</span>
                <span className="text-muted-foreground">
                  {!pkg.availableFrom && !pkg.availableUntil
                    ? "Fleksibel tanpa batas waktu"
                    : notStarted && pkg.availableFrom
                      ? `Dibuka ${formatDateTimeId(pkg.availableFrom)} (${formatRelativeRemainingId(pkg.availableFrom, nowDate)})`
                      : ended && pkg.availableUntil
                        ? `Berakhir pada ${formatDateTimeId(pkg.availableUntil)}`
                        : pkg.availableUntil
                          ? `Sampai ${formatDateTimeId(pkg.availableUntil)} (${formatRelativeRemainingId(pkg.availableUntil, nowDate)})`
                          : `Dibuka sejak ${formatDateTimeId(pkg.availableFrom)}`}
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <EyeIcon className="mt-0.5 size-4 shrink-0 text-info" />
              <div className="flex flex-col">
                <span className="font-medium">Pembahasan</span>
                <span className="text-muted-foreground">
                  Langsung terbuka setelah selesai mengerjakan
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <RepeatIcon className="mt-0.5 size-4 shrink-0 text-info" />
              <div className="flex flex-col">
                <span className="font-medium">Aturan Pengerjaan</span>
                <span className="text-muted-foreground">
                  Boleh diulang berkali-kali · Tanpa leaderboard publik
                  {pkg.enableAntiCheat ? " · Perpindahan tab dicatat" : ""}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Catatan Latihan:</p>
            <ul className="flex flex-col gap-1.5">
              {[
                "Hasil latihan tidak memengaruhi peringkat tryout resmi sehingga Anda bebas bereksperimen strategi pengerjaan.",
                "Jawaban tersimpan otomatis setiap kali Anda memilih opsi dan sesi dapat dilanjutkan jika tab sempat tertutup.",
                "Setelah menekan kumpulkan, pembahasan lengkap dan analisis per subtopik langsung tersedia.",
              ].map((tip) => (
                <li key={tip} className="flex items-start gap-2">
                  <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-info" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <div className="text-xs text-muted-foreground">
            {completedCount > 0 ? (
              <span>
                Dikerjakan <strong className="tabular-nums text-foreground">{completedCount}x</strong>
                {bestScore !== null && (
                  <>
                    {" · "}Skor terbaik{" "}
                    <strong className="tabular-nums text-foreground">{bestScore}</strong>
                  </>
                )}
              </span>
            ) : (
              <span>Belum pernah Anda coba</span>
            )}
          </div>

          {activeAttemptId ? (
            <Button
              size="lg"
              render={<Link to={`/exam/${activeAttemptId}`} />}
              nativeButton={false}
            >
              <PlayIcon data-icon="inline-start" />
              Lanjutkan Sesi Berjalan
            </Button>
          ) : ended ? (
            <Button size="lg" disabled>
              Periode Latihan Telah Berakhir
            </Button>
          ) : notStarted ? (
            <Button size="lg" disabled>
              Dibuka {formatDateTimeId(pkg.availableFrom)}
            </Button>
          ) : (
            <Form method="post">
              <Button size="lg" type="submit" disabled={isStarting || counts.total === 0}>
                {isStarting ? (
                  <Spinner data-icon="inline-start" />
                ) : completedCount > 0 ? (
                  <RefreshCwIcon data-icon="inline-start" />
                ) : (
                  <PlayIcon data-icon="inline-start" />
                )}
                {isStarting
                  ? "Menyiapkan Soal..."
                  : completedCount > 0
                    ? "Latihan Lagi"
                    : "Mulai Latihan"}
              </Button>
            </Form>
          )}
        </CardFooter>
      </Card>

      {recentAttempts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <HistoryIcon className="size-4 text-info" />
              Riwayat Latihan Anda pada Paket Ini
            </CardTitle>
            <CardDescription>
              Menampilkan {recentAttempts.length} percobaan terakhir dari total {completedCount} sesi selesai.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu Selesai</TableHead>
                  {counts.TWK > 0 && <TableHead className="text-right">TWK</TableHead>}
                  {counts.TIU > 0 && <TableHead className="text-right">TIU</TableHead>}
                  {counts.TKP > 0 && <TableHead className="text-right">TKP</TableHead>}
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Durasi</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentAttempts.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTimeId(item.submittedAt)}
                    </TableCell>
                    {counts.TWK > 0 && (
                      <TableCell className="text-right tabular-nums">{item.twkScore}</TableCell>
                    )}
                    {counts.TIU > 0 && (
                      <TableCell className="text-right tabular-nums">{item.tiuScore}</TableCell>
                    )}
                    {counts.TKP > 0 && (
                      <TableCell className="text-right tabular-nums">{item.tkpScore}</TableCell>
                    )}
                    <TableCell className="text-right font-semibold tabular-nums">
                      {item.totalScore}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                      {formatDurationId(item.durationSeconds)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        render={<Link to={`/results/${item.id}`} />}
                        nativeButton={false}
                      >
                        Lihat Hasil
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
