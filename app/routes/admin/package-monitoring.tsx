import { data, Link } from "react-router";
import type { Route } from "./+types/package-monitoring";
import { db } from "~/db";
import { getLeaderboardForPackage } from "~/lib/exam-engine.server";
import { formatDurationId } from "~/lib/cpns-rules";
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
import { ArrowLeftIcon, ShieldAlertIcon } from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `Monitoring ${loaderData?.pkg.title ?? ""} — Admin Falah ASN` }];
}

export async function loader({ params }: Route.LoaderArgs) {
  const pkg = await db.query.examPackages.findFirst({ where: { id: params.id! } });
  if (!pkg) throw data("Paket tidak ditemukan.", { status: 404 });

  const entries = await getLeaderboardForPackage(pkg.id);

  return {
    pkg: {
      id: pkg.id,
      slug: pkg.slug,
      title: pkg.title,
      maxTabSwitches: pkg.maxTabSwitches,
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
      tabSwitchCount: e.tabSwitchCount,
      flaggedCheat: e.flaggedCheat,
      status: e.status,
    })),
  };
}

export default function PackageMonitoringPage({ loaderData }: Route.ComponentProps) {
  const { pkg, entries } = loaderData;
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
        Kembali ke Paket Tryout
      </Button>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Monitoring: {pkg.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {entries.length} selesai · {passedCount} lulus passing grade · {flaggedCount} ditandai pindah tab &gt; {pkg.maxTabSwitches}x.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          render={<Link to={`/tryouts/${pkg.slug}/leaderboard`} />}
          nativeButton={false}
        >
          Lihat Versi Peserta
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Hasil Peserta &amp; Catatan Integritas</CardTitle>
          <CardDescription>
            Peserta dengan pindah tab berlebih tetap dihitung nilainya secara normal dan hanya diberi badge penanda untuk tinjauan.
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
                  <TableHead className="w-16 text-center">Rank</TableHead>
                  <TableHead>Peserta</TableHead>
                  <TableHead className="text-right">TWK</TableHead>
                  <TableHead className="text-right">TIU</TableHead>
                  <TableHead className="text-right">TKP</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Durasi</TableHead>
                  <TableHead>Ganti Tab</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.attemptId}>
                    <TableCell className="text-center font-semibold tabular-nums">
                      {e.rank}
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
                    <TableCell>
                      {e.flaggedCheat ? (
                        <Badge
                          variant="outline"
                          className="border-warning bg-warning/20 text-warning-ink gap-1 tabular-nums"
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
                      {e.passedAll ? (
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
