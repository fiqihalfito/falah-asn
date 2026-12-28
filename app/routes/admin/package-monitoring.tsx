import { data, Link } from "react-router";
import type { Route } from "./+types/package-monitoring";
import { db } from "~/db";
import { getPackageAttemptsForMonitoring } from "~/lib/exam-engine.server";
import { formatDateTimeId, formatDurationId } from "~/lib/cpns-rules";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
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
  BookOpenCheckIcon,
  ShieldAlertIcon,
  TrophyIcon,
} from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `Monitoring ${loaderData?.pkg.title ?? ""} — Admin Falah ASN` }];
}

export async function loader({ params }: Route.LoaderArgs) {
  const pkg = await db.query.examPackages.findFirst({ where: { id: params.id! } });
  if (!pkg) throw data("Paket tidak ditemukan.", { status: 404 });

  const entries = await getPackageAttemptsForMonitoring(pkg.id, pkg.mode);

  return {
    pkg: {
      id: pkg.id,
      slug: pkg.slug,
      title: pkg.title,
      mode: pkg.mode,
      enableAntiCheat: pkg.enableAntiCheat,
      maxTabSwitches: pkg.maxTabSwitches,
      hasPassingGrade:
        pkg.twkPassingGrade > 0 || pkg.tiuPassingGrade > 0 || pkg.tkpPassingGrade > 0,
    },
    entries: entries.map((e) => ({
      rank: e.rank,
      attemptId: e.attemptId,
      userName: e.userName,
      twkScore: e.twkScore,
      tiuScore: e.tiuScore,
      tkpScore: e.tkpScore,
      totalScore: e.totalScore,
      passedAll: e.passedAll,
      durationSeconds: e.durationSeconds,
      submittedAt: e.submittedAt?.toISOString() ?? null,
      tabSwitchCount: e.tabSwitchCount,
      flaggedCheat: e.flaggedCheat,
      status: e.status,
    })),
  };
}

export default function PackageMonitoringPage({ loaderData }: Route.ComponentProps) {
  const { pkg, entries } = loaderData;
  const isPractice = pkg.mode === "practice";
  const flaggedCount = entries.filter((e) => e.flaggedCheat).length;
  const passedCount = entries.filter((e) => e.passedAll).length;

  return (
    <div className="flex flex-col gap-6">
      <Button
        variant="ghost"
        size="sm"
        className="w-fit"
        render={<Link to="/admin/packages" />}
        nativeButton={false}
      >
        <ArrowLeftIcon data-icon="inline-start" />
        Kembali ke Paket Soal
      </Button>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Monitoring: {pkg.title}
            </h1>
            {isPractice ? (
              <Badge variant="secondary">
                <BookOpenCheckIcon data-icon="inline-start" />
                Latihan
              </Badge>
            ) : (
              <Badge>
                <TrophyIcon data-icon="inline-start" />
                Tryout SKD
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {isPractice ? (
              <>
                {entries.length} sesi selesai · diurutkan dari waktu selesai terbaru
                {pkg.hasPassingGrade ? ` · ${passedCount} lulus passing grade` : ""}
                {pkg.enableAntiCheat || flaggedCount > 0
                  ? ` · ${flaggedCount} ditandai pindah tab > ${pkg.maxTabSwitches}x`
                  : ""}
                .
              </>
            ) : (
              <>
                {entries.length} selesai · {passedCount} lulus passing grade ·{" "}
                {flaggedCount} ditandai pindah tab &gt; {pkg.maxTabSwitches}x.
              </>
            )}
          </p>
        </div>
        {!isPractice && (
          <Button
            variant="outline"
            size="sm"
            render={<Link to={`/tryouts/${pkg.slug}/leaderboard`} />}
            nativeButton={false}
          >
            Lihat Versi Peserta
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {isPractice ? "Riwayat Sesi Latihan Peserta" : "Hasil Peserta & Catatan Integritas"}
          </CardTitle>
          <CardDescription>
            {isPractice
              ? "Paket latihan dapat diulang tanpa leaderboard resmi dan diurutkan berdasarkan waktu selesai terbaru."
              : "Peserta dengan pindah tab berlebih tetap dihitung nilainya secara normal dan hanya diberi badge penanda untuk tinjauan."}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {entries.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              Belum ada peserta yang menyelesaikan paket ini.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16 text-center">
                    {isPractice ? "No." : "Rank"}
                  </TableHead>
                  <TableHead>Peserta</TableHead>
                  <TableHead className="text-right">TWK</TableHead>
                  <TableHead className="text-right">TIU</TableHead>
                  <TableHead className="text-right">TKP</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Durasi</TableHead>
                  {isPractice && <TableHead>Waktu Selesai</TableHead>}
                  <TableHead>Ganti Tab</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e, idx) => (
                  <TableRow key={e.attemptId}>
                    <TableCell className="text-center font-semibold tabular-nums">
                      {isPractice ? idx + 1 : e.rank}
                    </TableCell>
                    <TableCell className="font-medium">{e.userName}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.twkScore}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.tiuScore}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.tkpScore}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {e.totalScore}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                      {formatDurationId(e.durationSeconds)}
                    </TableCell>
                    {isPractice && (
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTimeId(e.submittedAt)}
                      </TableCell>
                    )}
                    <TableCell>
                      {e.flaggedCheat ? (
                        <Badge
                          variant="outline"
                          className="gap-1 border-warning bg-warning/20 text-warning-ink tabular-nums"
                        >
                          <ShieldAlertIcon className="size-3" />
                          {e.tabSwitchCount}x (Berlebih)
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {e.tabSwitchCount}x
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {isPractice && !pkg.hasPassingGrade ? (
                        <Badge variant="outline">Selesai</Badge>
                      ) : e.passedAll ? (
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
