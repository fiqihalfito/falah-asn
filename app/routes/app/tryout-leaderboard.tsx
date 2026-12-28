import { useState } from "react";
import { data, Link } from "react-router";
import type { Route } from "./+types/tryout-leaderboard";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { getLeaderboardForPackage } from "~/lib/exam-engine.server";
import { formatDurationId } from "~/lib/cpns-rules";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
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
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { ArrowLeftIcon, SearchIcon, TrophyIcon } from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `Leaderboard ${loaderData?.pkg.title ?? ""} — Falah ASN` }];
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const pkg = await db.query.examPackages.findFirst({
    where: { slug: params.slug! },
  });

  if (!pkg) {
    throw data("Paket tryout tidak ditemukan.", { status: 404 });
  }
  if (pkg.mode !== "tryout_skd") {
    throw data("Leaderboard hanya tersedia untuk paket Tryout SKD.", { status: 404 });
  }

  const rows = await getLeaderboardForPackage(pkg.id);

  return {
    userId: user.id,
    pkg: {
      slug: pkg.slug,
      title: pkg.title,
      twkPassingGrade: pkg.twkPassingGrade,
      tiuPassingGrade: pkg.tiuPassingGrade,
      tkpPassingGrade: pkg.tkpPassingGrade,
    },
    entries: rows.map((r) => ({
      rank: r.rank,
      attemptId: r.attemptId,
      userId: r.userId,
      userName: r.userName,
      userAvatar: r.userAvatar,
      twkScore: r.twkScore,
      tiuScore: r.tiuScore,
      tkpScore: r.tkpScore,
      totalScore: r.totalScore,
      passedAll: r.passedAll,
      durationSeconds: r.durationSeconds,
    })),
  };
}

export default function TryoutLeaderboardPage({ loaderData }: Route.ComponentProps) {
  const { userId, pkg, entries } = loaderData;
  const [query, setQuery] = useState("");

  const filtered = entries.filter((e) =>
    e.userName.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const myEntry = entries.find((e) => e.userId === userId);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link to={`/tryouts/${pkg.slug}`} />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          Kembali ke Detail Paket
        </Button>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="gap-1">
            <TrophyIcon className="size-3" />
            Leaderboard Resmi SKD
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {pkg.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          Kriteria peringkat: Lulus Passing Grade (TWK ≥ {pkg.twkPassingGrade}, TIU ≥{" "}
          {pkg.tiuPassingGrade}, TKP ≥ {pkg.tkpPassingGrade}) → Total → TKP → TIU → TWK →
          Durasi tercepat.
        </p>
      </div>

      {myEntry && (
        <Card className="border-primary/40 bg-accent/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground tabular-nums">
                #{myEntry.rank}
              </div>
              <div>
                <div className="text-sm font-semibold">Peringkat Anda Saat Ini</div>
                <div className="text-xs text-muted-foreground">
                  TWK {myEntry.twkScore} · TIU {myEntry.tiuScore} · TKP {myEntry.tkpScore} · Durasi{" "}
                  {formatDurationId(myEntry.durationSeconds)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold tabular-nums text-primary">
                {myEntry.totalScore}
              </span>
              <Button
                size="sm"
                variant="outline"
                render={<Link to={`/results/${myEntry.attemptId}`} />}
                nativeButton={false}
              >
                Hasil Saya
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Daftar Peringkat ({entries.length} Peserta)
            </CardTitle>
            <CardDescription>
              Diperbarui otomatis setiap kali peserta menyelesaikan tryout dalam periode aktif.
            </CardDescription>
          </div>
          <InputGroup className="sm:w-64">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Cari nama peserta..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </InputGroup>
        </CardHeader>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <TrophyIcon />
                </EmptyMedia>
                <EmptyTitle>Belum Ada Data Ranking</EmptyTitle>
                <EmptyDescription>
                  Jadilah peserta pertama yang menyelesaikan paket tryout ini.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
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
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row) => (
                  <TableRow
                    key={row.attemptId}
                    className={row.userId === userId ? "bg-accent/40 font-medium" : undefined}
                  >
                    <TableCell className="text-center font-semibold tabular-nums">
                      {row.rank <= 3 ? (
                        <Badge
                          variant={row.rank === 1 ? "default" : "secondary"}
                          className="tabular-nums"
                        >
                          #{row.rank}
                        </Badge>
                      ) : (
                        row.rank
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="size-7">
                          {row.userAvatar && (
                            <AvatarImage src={row.userAvatar} alt={row.userName} />
                          )}
                          <AvatarFallback>
                            {row.userName.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="truncate">{row.userName}</span>
                        {row.userId === userId && <Badge variant="outline">Anda</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.twkScore}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.tiuScore}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.tkpScore}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {row.totalScore}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                      {formatDurationId(row.durationSeconds)}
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
