import { Link } from "react-router";
import { desc, eq, sql } from "drizzle-orm";
import type { Route } from "./+types/index";
import { db } from "~/db";
import { examAttempts, examPackages, questions, users } from "~/db/schema";
import { getDailyNewUsers } from "~/lib/admin-users.server";
import { parseUserGrowthRange } from "~/lib/admin-users-shared";
import { formatDateTimeId } from "~/lib/cpns-rules";
import { NewUsersLineChart } from "~/components/admin/new-users-line-chart";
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
  ClipboardListIcon,
  DatabaseIcon,
  ShieldAlertIcon,
  SparklesIcon,
  UsersIcon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Ringkasan Admin — Falah ASN" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const range = parseUserGrowthRange(
    new URL(request.url).searchParams.get("range"),
  );

  const [
    catCounts,
    pkgCounts,
    [{ userCount }],
    [{ flaggedCount }],
    recentFlagged,
    userGrowth,
  ] = await Promise.all([
    db
      .select({
        category: questions.category,
        count: sql<number>`count(*)::int`,
      })
      .from(questions)
      .where(eq(questions.isActive, true))
      .groupBy(questions.category),
    db
      .select({
        mode: examPackages.mode,
        count: sql<number>`count(*)::int`,
      })
      .from(examPackages)
      .groupBy(examPackages.mode),
    db.select({ userCount: sql<number>`count(*)::int` }).from(users),
    db
      .select({ flaggedCount: sql<number>`count(*)::int` })
      .from(examAttempts)
      .where(eq(examAttempts.flaggedCheat, true)),
    db
      .select({
        id: examAttempts.id,
        title: examAttempts.title,
        userName: users.name,
        userEmail: users.email,
        tabSwitchCount: examAttempts.tabSwitchCount,
        maxTabSwitches: examAttempts.maxTabSwitches,
        totalScore: examAttempts.totalScore,
        submittedAt: examAttempts.submittedAt,
      })
      .from(examAttempts)
      .innerJoin(users, eq(users.id, examAttempts.userId))
      .where(eq(examAttempts.flaggedCheat, true))
      .orderBy(desc(examAttempts.createdAt))
      .limit(8),
    getDailyNewUsers(range),
  ]);

  const byCat = { TWK: 0, TIU: 0, TKP: 0 };
  for (const c of catCounts) byCat[c.category] = c.count;

  const pkgByMode = { tryout_skd: 0, practice: 0 };
  for (const p of pkgCounts) pkgByMode[p.mode] = p.count;

  return {
    byCat,
    totalQuestions: byCat.TWK + byCat.TIU + byCat.TKP,
    pkgCount: pkgByMode.tryout_skd + pkgByMode.practice,
    pkgByMode,
    userCount,
    flaggedCount,
    recentFlagged: recentFlagged.map((r) => ({
      ...r,
      submittedAt: r.submittedAt?.toISOString() ?? null,
    })),
    userGrowth,
  };
}

export default function AdminIndexPage({ loaderData }: Route.ComponentProps) {
  const {
    byCat,
    totalQuestions,
    pkgCount,
    pkgByMode,
    userCount,
    flaggedCount,
    recentFlagged,
    userGrowth,
  } = loaderData;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Ringkasan Administrator</h1>
          <p className="text-sm text-muted-foreground">
            Kelola bank soal melalui alur impor &amp; review AI, paket soal Tryout SKD &amp; Latihan, dan pantau integritas sesi peserta.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            render={<Link to="/admin/questions" />}
            nativeButton={false}
          >
            <DatabaseIcon data-icon="inline-start" />
            Kelola Bank Soal
          </Button>
          <Button render={<Link to="/admin/questions/import" />} nativeButton={false}>
            <SparklesIcon data-icon="inline-start" />
            Impor &amp; Review AI
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Bank Soal Aktif
              <DatabaseIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{totalQuestions}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            TWK {byCat.TWK} · TIU {byCat.TIU} · TKP {byCat.TKP}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Paket Soal
              <ClipboardListIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{pkgCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {pkgByMode.tryout_skd} Tryout · {pkgByMode.practice} Latihan
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Pengguna Terdaftar
              <UsersIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{userCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            <span className="tabular-nums">
              +{userGrowth.todayCount.toLocaleString("id-ID")} hari ini
            </span>{" "}
            · Peserta &amp; administrator
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              Catatan Pindah Tab
              <ShieldAlertIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{flaggedCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Sesi melebihi batas ganti tab
          </CardContent>
        </Card>
      </div>

      <NewUsersLineChart data={userGrowth} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Catatan Aktivitas Pindah Tab Terbaru (&gt; batas)
          </CardTitle>
          <CardDescription>
            Sesuai kebijakan non-destruktif, ujian peserta tetap berjalan normal dan hanya ditandai untuk tinjauan admin.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {recentFlagged.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted-foreground">
              Tidak ada sesi dengan penanda perpindahan tab berlebih.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Peserta</TableHead>
                  <TableHead>Paket Ujian</TableHead>
                  <TableHead className="text-right">Ganti Tab</TableHead>
                  <TableHead className="text-right">Skor</TableHead>
                  <TableHead>Waktu Selesai</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentFlagged.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.userName}</div>
                      <div className="text-xs text-muted-foreground">{r.userEmail}</div>
                    </TableCell>
                    <TableCell className="max-w-52 truncate">{r.title}</TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant="outline"
                        className="border-warning bg-warning/20 text-warning-ink tabular-nums"
                      >
                        {r.tabSwitchCount}x (batas {r.maxTabSwitches})
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {r.totalScore}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTimeId(r.submittedAt)}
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
