import { data, Form, Link, redirect, useNavigation } from "react-router";
import { and, eq } from "drizzle-orm";
import type { Route } from "./+types/tryout-detail";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examAttempts, packageQuestions, questions } from "~/db/schema";
import { startTryoutAttempt } from "~/lib/exam-engine.server";
import {
  REVEAL_POLICY_LABELS,
  formatDateTimeId,
  formatMinutesLabel,
  formatRelativeRemainingId,
} from "~/lib/cpns-rules";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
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
  AlertTriangleIcon,
  ArrowLeftIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ClockIcon,
  EyeIcon,
  PlayIcon,
  ShieldCheckIcon,
  TrophyIcon,
} from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `${loaderData?.pkg.title ?? "Detail Tryout"} — Falah ASN` }];
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const slug = params.slug!;

  const pkg = await db.query.examPackages.findFirst({
    where: { slug, status: "published" },
  });

  if (!pkg) {
    throw data("Paket tryout tidak ditemukan.", { status: 404 });
  }
  if (pkg.mode === "practice") {
    throw redirect(`/practice/${pkg.slug}`);
  }

  const [qRows, existingAttempt] = await Promise.all([
    db
      .select({ category: questions.category })
      .from(packageQuestions)
      .innerJoin(questions, eq(questions.id, packageQuestions.questionId))
      .where(and(eq(packageQuestions.packageId, pkg.id), eq(questions.isActive, true))),
    db.query.examAttempts.findFirst({
      where: { userId: user.id, packageId: pkg.id, mode: "tryout_skd" },
    }),
  ]);

  const counts = {
    TWK: qRows.filter((q) => q.category === "TWK").length,
    TIU: qRows.filter((q) => q.category === "TIU").length,
    TKP: qRows.filter((q) => q.category === "TKP").length,
    total: qRows.length,
  };

  return {
    serverNow: new Date().toISOString(),
    pkg,
    counts,
    existingAttempt: existingAttempt
      ? {
          id: existingAttempt.id,
          status: existingAttempt.status,
          totalScore: existingAttempt.totalScore,
          passedAll: existingAttempt.passedAll,
        }
      : null,
  };
}

export async function action({ params, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const result = await startTryoutAttempt({
    userId: user.id,
    packageSlug: params.slug!,
  });

  if (!result.ok) {
    return data({ error: result.message }, { status: 400 });
  }

  return redirect(`/exam/${result.attemptId}`);
}

export default function TryoutDetailPage({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { serverNow, pkg, counts, existingAttempt } = loaderData;
  const navigation = useNavigation();
  const isStarting = navigation.state === "submitting";
  const nowDate = new Date(serverNow);

  const fromMs = pkg.availableFrom ? new Date(pkg.availableFrom).getTime() : null;
  const untilMs = pkg.availableUntil ? new Date(pkg.availableUntil).getTime() : null;
  const notStarted = fromMs !== null && nowDate.getTime() < fromMs;
  const ended = untilMs !== null && nowDate.getTime() >= untilMs;
  const minutesUntilEnd =
    untilMs !== null ? Math.max(0, Math.floor((untilMs - nowDate.getTime()) / 60000)) : null;
  const willBeTruncated =
    pkg.enforceHardCutoff &&
    minutesUntilEnd !== null &&
    minutesUntilEnd > 0 &&
    minutesUntilEnd < pkg.durationMinutes;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link to="/tryouts" />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          Kembali ke Daftar Tryout
        </Button>
        <Button
          variant="outline"
          size="sm"
          render={<Link to={`/tryouts/${pkg.slug}/leaderboard`} />}
          nativeButton={false}
        >
          <TrophyIcon data-icon="inline-start" />
          Lihat Leaderboard
        </Button>
      </div>

      {actionData?.error && (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>Tidak Dapat Memulai Ujian</AlertTitle>
          <AlertDescription>{actionData.error}</AlertDescription>
        </Alert>
      )}

      {willBeTruncated && !existingAttempt && (
        <Alert className="border-warning bg-warning/15 text-foreground">
          <AlertTriangleIcon className="text-warning-ink" />
          <AlertTitle>Perhatian: Sisa Periode Kurang dari Durasi Normal!</AlertTitle>
          <AlertDescription>
            Periode tryout ini berakhir pada{" "}
            <strong>{formatDateTimeId(pkg.availableUntil)}</strong> (tersisa sekitar{" "}
            <strong>{minutesUntilEnd} menit</strong>), sedangkan durasi normal ujian adalah{" "}
            <strong>{pkg.durationMinutes} menit</strong>. Jika Anda mulai sekarang, timer
            pribadi Anda akan otomatis berhenti tepat saat periode tryout berakhir.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Tryout SKD · Leaderboard</Badge>
            <Badge variant="outline">1x Pengerjaan per Periode</Badge>
            {pkg.enableAntiCheat && (
              <Badge variant="outline" className="gap-1">
                <ShieldCheckIcon className="size-3" />
                Deteksi Pindah Tab
              </Badge>
            )}
          </div>
          <CardTitle className="pt-2 text-2xl sm:text-3xl">{pkg.title}</CardTitle>
          <CardDescription className="text-base">{pkg.description}</CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-6">
          {/* Komposisi Soal & PG */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { code: "TWK", label: "Wawasan Kebangsaan", count: counts.TWK, pg: pkg.twkPassingGrade },
              { code: "TIU", label: "Intelegensia Umum", count: counts.TIU, pg: pkg.tiuPassingGrade },
              { code: "TKP", label: "Karakteristik Pribadi", count: counts.TKP, pg: pkg.tkpPassingGrade },
            ].map((c) => (
              <div
                key={c.code}
                className="flex flex-col gap-1 rounded-xl border bg-muted/40 p-4"
              >
                <div className="flex items-center justify-between">
                  <Badge variant="secondary">{c.code}</Badge>
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {c.count} soal
                  </span>
                </div>
                <span className="text-sm font-medium">{c.label}</span>
                <span className="text-xs text-muted-foreground">
                  Ambang Batas: <strong className="tabular-nums text-foreground">{c.pg}</strong>
                </span>
              </div>
            ))}
          </div>

          {/* Informasi Teknis */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border p-4 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <ClockIcon className="mt-0.5 size-4 text-primary" />
              <div className="flex flex-col">
                <span className="font-medium">Durasi Pengerjaan</span>
                <span className="text-muted-foreground">
                  {formatMinutesLabel(pkg.durationMinutes)} ({counts.total} soal total)
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CalendarClockIcon className="mt-0.5 size-4 text-primary" />
              <div className="flex flex-col">
                <span className="font-medium">Periode Tersedia</span>
                <span className="text-muted-foreground">
                  {pkg.availableUntil
                    ? `Sampai ${formatDateTimeId(pkg.availableUntil)} (${formatRelativeRemainingId(pkg.availableUntil, nowDate)})`
                    : "Fleksibel tanpa batas akhir"}
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <EyeIcon className="mt-0.5 size-4 text-primary" />
              <div className="flex flex-col">
                <span className="font-medium">Pembukaan Pembahasan</span>
                <span className="text-muted-foreground">
                  {REVEAL_POLICY_LABELS[pkg.revealExplanationPolicy]}
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheckIcon className="mt-0.5 size-4 text-primary" />
              <div className="flex flex-col">
                <span className="font-medium">Aturan Integritas</span>
                <span className="text-muted-foreground">
                  Urutan soal &amp; opsi diacak lalu dikunci. Perpindahan tab dicatat (penanda bila &gt; {pkg.maxTabSwitches}x, ujian tetap berjalan).
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Sebelum Anda Memulai:</p>
            <ul className="flex flex-col gap-1.5">
              {[
                "Pastikan koneksi internet stabil. Jawaban otomatis tersimpan setiap kali Anda memilih opsi.",
                "Timer mengacu pada jam server dan tidak dapat dihentikan sementara dengan menutup tab.",
                "Kunci jawaban dan bobot nilai tidak dikirim ke browser hingga sesi selesai.",
              ].map((tip) => (
                <li key={tip} className="flex items-start gap-2">
                  <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap justify-end gap-3 border-t pt-5">
          {existingAttempt?.status === "in_progress" ? (
            <Button
              size="lg"
              render={<Link to={`/exam/${existingAttempt.id}`} />}
              nativeButton={false}
            >
              <PlayIcon data-icon="inline-start" />
              Lanjutkan Sesi Berjalan
            </Button>
          ) : existingAttempt ? (
            <Button
              size="lg"
              render={<Link to={`/results/${existingAttempt.id}`} />}
              nativeButton={false}
            >
              Lihat Hasil &amp; Evaluasi (Skor {existingAttempt.totalScore})
            </Button>
          ) : ended ? (
            <Button size="lg" disabled>
              Periode Tryout Telah Berakhir
            </Button>
          ) : notStarted ? (
            <Button size="lg" disabled>
              Dibuka {formatDateTimeId(pkg.availableFrom)}
            </Button>
          ) : willBeTruncated ? (
            <AlertDialog>
              <AlertDialogTrigger render={<Button size="lg" disabled={isStarting} />}>
                {isStarting ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <PlayIcon data-icon="inline-start" />
                )}
                Mulai Sekarang (Sisa {minutesUntilEnd} Menit)
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Konfirmasi Waktu Terpotong</AlertDialogTitle>
                  <AlertDialogDescription>
                    Sisa waktu periode tryout tinggal{" "}
                    <strong>{minutesUntilEnd} menit</strong> (kurang dari durasi normal{" "}
                    {pkg.durationMinutes} menit). Ujian akan otomatis dikumpulkan tepat saat
                    periode berakhir. Yakin ingin memulai sekarang?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Batal</AlertDialogCancel>
                  <Form method="post">
                    <AlertDialogAction type="submit">
                      Ya, Mulai Sekarang
                    </AlertDialogAction>
                  </Form>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <Form method="post">
              <Button size="lg" type="submit" disabled={isStarting || counts.total === 0}>
                {isStarting ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <PlayIcon data-icon="inline-start" />
                )}
                {isStarting ? "Menyiapkan Soal..." : "Mulai Ujian Sekarang"}
              </Button>
            </Form>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
