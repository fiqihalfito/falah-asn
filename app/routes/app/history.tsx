import { Link } from "react-router";
import { desc, eq } from "drizzle-orm";
import type { Route } from "./+types/history";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examAttempts } from "~/db/schema";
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
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { HistoryIcon } from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Riwayat Ujian — Falah ASN" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const rows = await db
    .select()
    .from(examAttempts)
    .where(eq(examAttempts.userId, user.id))
    .orderBy(desc(examAttempts.createdAt));

  return {
    attempts: rows.map((r) => ({
      id: r.id,
      title: r.title,
      mode: r.mode,
      status: r.status,
      twkScore: r.twkScore,
      tiuScore: r.tiuScore,
      tkpScore: r.tkpScore,
      totalScore: r.totalScore,
      passedAll: r.passedAll,
      startedAt: r.startedAt.toISOString(),
      submittedAt: r.submittedAt?.toISOString() ?? null,
      durationSeconds:
        r.submittedAt && r.startedAt
          ? Math.max(0, Math.round((r.submittedAt.getTime() - r.startedAt.getTime()) / 1000))
          : 0,
      tabSwitchCount: r.tabSwitchCount,
      flaggedCheat: r.flaggedCheat,
    })),
  };
}

export default function HistoryPage({ loaderData }: Route.ComponentProps) {
  const { attempts } = loaderData;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Riwayat Ujian &amp; Latihan
        </h1>
        <p className="text-sm text-muted-foreground">
          Seluruh hasil Tryout SKD dan sesi latihan topik Anda tersimpan rapi di sini.
        </p>
      </div>

      {attempts.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HistoryIcon />
            </EmptyMedia>
            <EmptyTitle>Belum Ada Riwayat Pengerjaan</EmptyTitle>
            <EmptyDescription>
              Mulai Tryout SKD atau Latihan Topik pertama Anda untuk memantau perkembangan nilai.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/tryouts" />} nativeButton={false}>
              Pilih Tryout SKD
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Daftar Sesi ({attempts.length})</CardTitle>
            <CardDescription>
              Klik &quot;Lihat Hasil&quot; untuk membuka analisis skor dan pembahasan.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sesi Ujian</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Waktu Mulai</TableHead>
                  <TableHead className="text-right">TWK</TableHead>
                  <TableHead className="text-right">TIU</TableHead>
                  <TableHead className="text-right">TKP</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attempts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="max-w-56 truncate font-medium">
                      {a.title}
                    </TableCell>
                    <TableCell>
                      <Badge variant={a.mode === "tryout_skd" ? "default" : "secondary"}>
                        {a.mode === "tryout_skd" ? "Tryout" : "Latihan"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <div>{formatDateTimeId(a.startedAt)}</div>
                      {a.status !== "in_progress" && (
                        <div className="tabular-nums">
                          Durasi {formatDurationId(a.durationSeconds)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{a.twkScore}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.tiuScore}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.tkpScore}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {a.totalScore}
                    </TableCell>
                    <TableCell>
                      {a.status === "in_progress" ? (
                        <Badge variant="outline">Berlangsung</Badge>
                      ) : a.mode === "practice" ? (
                        <Badge variant="secondary">Selesai</Badge>
                      ) : a.passedAll ? (
                        <Badge className="bg-success text-success-foreground">
                          Lulus PG
                        </Badge>
                      ) : (
                        <Badge variant="destructive">Belum Lulus</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {a.status === "in_progress" ? (
                        <Button
                          size="sm"
                          render={<Link to={`/exam/${a.id}`} />}
                          nativeButton={false}
                        >
                          Lanjutkan
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          render={<Link to={`/results/${a.id}`} />}
                          nativeButton={false}
                        >
                          Lihat Hasil
                        </Button>
                      )}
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
