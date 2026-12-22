import { Link } from "react-router";
import { desc, eq, sql } from "drizzle-orm";
import type { Route } from "./+types/packages";
import { db } from "~/db";
import { examAttempts, examPackages, packageQuestions } from "~/db/schema";
import { formatDateTimeId, formatMinutesLabel } from "~/lib/cpns-rules";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { ActivityIcon, PencilIcon, PlusIcon } from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Paket Tryout — Admin Falah ASN" }];
}

export async function loader() {
  const rows = await db
    .select({
      id: examPackages.id,
      slug: examPackages.slug,
      title: examPackages.title,
      status: examPackages.status,
      durationMinutes: examPackages.durationMinutes,
      twkPassingGrade: examPackages.twkPassingGrade,
      tiuPassingGrade: examPackages.tiuPassingGrade,
      tkpPassingGrade: examPackages.tkpPassingGrade,
      availableFrom: examPackages.availableFrom,
      availableUntil: examPackages.availableUntil,
      questionCount: sql<number>`count(distinct ${packageQuestions.questionId})::int`,
      attemptCount: sql<number>`count(distinct ${examAttempts.id})::int`,
    })
    .from(examPackages)
    .leftJoin(packageQuestions, eq(packageQuestions.packageId, examPackages.id))
    .leftJoin(examAttempts, eq(examAttempts.packageId, examPackages.id))
    .groupBy(examPackages.id)
    .orderBy(desc(examPackages.createdAt));

  return {
    packages: rows.map((r) => ({
      ...r,
      availableFrom: r.availableFrom?.toISOString() ?? null,
      availableUntil: r.availableUntil?.toISOString() ?? null,
    })),
  };
}

export default function AdminPackagesPage({ loaderData }: Route.ComponentProps) {
  const { packages } = loaderData;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Paket Tryout SKD</h1>
          <p className="text-sm text-muted-foreground">
            Atur jadwal periode fleksibel, passing grade dinamis, kebijakan pembahasan, dan daftar soal tiap paket.
          </p>
        </div>
        <Button render={<Link to="/admin/packages/new" />} nativeButton={false}>
          <PlusIcon data-icon="inline-start" />
          Buat Paket Baru
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Paket ({packages.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Paket</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Periode</TableHead>
                <TableHead className="text-right">Soal</TableHead>
                <TableHead className="text-right">Peserta</TableHead>
                <TableHead>Passing Grade</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {packages.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">{p.title}</div>
                    <div className="text-xs text-muted-foreground">
                      /{p.slug} · {formatMinutesLabel(p.durationMinutes)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={p.status === "published" ? "default" : "secondary"}
                      className="capitalize"
                    >
                      {p.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    <div>Mulai: {formatDateTimeId(p.availableFrom)}</div>
                    <div>Tutup: {formatDateTimeId(p.availableUntil)}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{p.questionCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.attemptCount}</TableCell>
                  <TableCell className="text-xs tabular-nums">
                    {p.twkPassingGrade} / {p.tiuPassingGrade} / {p.tkpPassingGrade}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        render={<Link to={`/admin/packages/${p.id}/monitoring`} />}
                        nativeButton={false}
                      >
                        <ActivityIcon data-icon="inline-start" />
                        Monitor
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        render={<Link to={`/admin/packages/${p.id}/edit`} />}
                        nativeButton={false}
                        aria-label="Edit paket"
                      >
                        <PencilIcon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
