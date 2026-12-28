import { useEffect, useState } from "react";
import { data, Link, useFetcher } from "react-router";
import { desc, eq, sql } from "drizzle-orm";
import type { Route } from "./+types/packages";
import { db } from "~/db";
import { examAttempts, examPackages, packageQuestions } from "~/db/schema";
import { formatDateTimeId, formatMinutesLabel, type ExamMode } from "~/lib/cpns-rules";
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
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Spinner } from "~/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  ActivityIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  ArchiveIcon,
  BookOpenCheckIcon,
  CheckCircle2Icon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Paket Soal — Admin Falah ASN" }];
}

export async function loader() {
  const rows = await db
    .select({
      id: examPackages.id,
      slug: examPackages.slug,
      title: examPackages.title,
      mode: examPackages.mode,
      status: examPackages.status,
      durationMinutes: examPackages.durationMinutes,
      twkPassingGrade: examPackages.twkPassingGrade,
      tiuPassingGrade: examPackages.tiuPassingGrade,
      tkpPassingGrade: examPackages.tkpPassingGrade,
      availableFrom: examPackages.availableFrom,
      availableUntil: examPackages.availableUntil,
      questionCount: sql<number>`count(distinct ${packageQuestions.questionId})::int`,
      attemptCount: sql<number>`count(distinct ${examAttempts.id})::int`,
      inProgressCount: sql<number>`count(distinct ${examAttempts.id}) filter (where ${examAttempts.status} = 'in_progress')::int`,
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

type ActionResult =
  | { ok: true; intent: "delete" | "archive"; message: string }
  | { ok: false; intent: "delete" | "archive" | "unknown"; error: string };

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");
  const id = String(formData.get("id") ?? "").trim();

  if (!id) {
    return data<ActionResult>(
      { ok: false, intent: "unknown", error: "ID paket tidak valid." },
      { status: 400 },
    );
  }

  const pkg = await db.query.examPackages.findFirst({ where: { id } });
  if (!pkg) {
    return data<ActionResult>(
      { ok: false, intent: "unknown", error: "Paket soal tidak ditemukan." },
      { status: 404 },
    );
  }

  if (intent === "archive") {
    await db
      .update(examPackages)
      .set({ status: "archived" })
      .where(eq(examPackages.id, id));
    return data<ActionResult>({
      ok: true,
      intent: "archive",
      message: `Paket "${pkg.title}" telah diarsipkan. Riwayat peserta & leaderboard tetap aman.`,
    });
  }

  if (intent === "delete") {
    const [attemptStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        inProgress: sql<number>`count(*) filter (where ${examAttempts.status} = 'in_progress')::int`,
      })
      .from(examAttempts)
      .where(eq(examAttempts.packageId, id));

    const totalAttempts = attemptStats?.total ?? 0;
    const inProgressAttempts = attemptStats?.inProgress ?? 0;

    if (totalAttempts > 0) {
      return data<ActionResult>(
        {
          ok: false,
          intent: "delete",
          error: `Paket "${pkg.title}" tidak dapat dihapus permanen karena sudah memiliki ${totalAttempts} riwayat peserta${inProgressAttempts > 0 ? ` (${inProgressAttempts} sedang mengerjakan)` : ""}. Gunakan opsi Arsipkan agar leaderboard dan riwayat nilai tetap utuh.`,
        },
        { status: 409 },
      );
    }

    await db.delete(examPackages).where(eq(examPackages.id, id));
    return data<ActionResult>({
      ok: true,
      intent: "delete",
      message: `Paket "${pkg.title}" berhasil dihapus permanen. Soal-soal di Bank Soal tetap aman.`,
    });
  }

  return data<ActionResult>(
    { ok: false, intent: "unknown", error: "Aksi tidak dikenali." },
    { status: 400 },
  );
}

type PackageRow = Route.ComponentProps["loaderData"]["packages"][number];

export default function AdminPackagesPage({ loaderData }: Route.ComponentProps) {
  const { packages } = loaderData;
  const fetcher = useFetcher<ActionResult>();
  const [targetPkg, setTargetPkg] = useState<PackageRow | null>(null);
  const [modeFilter, setModeFilter] = useState<"ALL" | ExamMode>("ALL");

  const isSubmitting = fetcher.state !== "idle";
  const tryoutCount = packages.filter((p) => p.mode === "tryout_skd").length;
  const practiceCount = packages.filter((p) => p.mode === "practice").length;
  const filteredPackages =
    modeFilter === "ALL" ? packages : packages.filter((p) => p.mode === modeFilter);

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data) {
      setTargetPkg(null);
    }
  }, [fetcher.state, fetcher.data]);

  const submitIntent = (intent: "delete" | "archive", id: string) => {
    const formData = new FormData();
    formData.set("intent", intent);
    formData.set("id", id);
    fetcher.submit(formData, { method: "post" });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Paket Soal</h1>
          <p className="text-sm text-muted-foreground">
            Kelola paket Tryout SKD resmi maupun Paket Latihan fleksibel, jadwal periode, passing grade dinamis, kebijakan pembahasan, dan daftar soal.
          </p>
        </div>
        <Button render={<Link to="/admin/packages/new" />} nativeButton={false}>
          <PlusIcon data-icon="inline-start" />
          Buat Paket Baru
        </Button>
      </div>

      {fetcher.data && fetcher.data.ok && (
        <Alert>
          <CheckCircle2Icon />
          <AlertTitle>
            {fetcher.data.intent === "delete" ? "Paket Dihapus" : "Paket Diarsipkan"}
          </AlertTitle>
          <AlertDescription>{fetcher.data.message}</AlertDescription>
        </Alert>
      )}

      {fetcher.data && !fetcher.data.ok && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Memproses Paket</AlertTitle>
          <AlertDescription>{fetcher.data.error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">
            Daftar Paket ({filteredPackages.length})
          </CardTitle>
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            value={[modeFilter]}
            onValueChange={(vals) => {
              const next = vals[0] as "ALL" | ExamMode | undefined;
              if (next) setModeFilter(next);
            }}
          >
            <ToggleGroupItem value="ALL">Semua ({packages.length})</ToggleGroupItem>
            <ToggleGroupItem value="tryout_skd">Tryout SKD ({tryoutCount})</ToggleGroupItem>
            <ToggleGroupItem value="practice">Latihan ({practiceCount})</ToggleGroupItem>
          </ToggleGroup>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Paket</TableHead>
                <TableHead>Jenis</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Periode</TableHead>
                <TableHead className="text-right">Soal</TableHead>
                <TableHead className="text-right">Peserta</TableHead>
                <TableHead>Passing Grade</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredPackages.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="px-6 py-10 text-center text-sm text-muted-foreground"
                  >
                    Belum ada paket pada filter ini.
                  </TableCell>
                </TableRow>
              ) : (
                filteredPackages.map((p) => {
                  const isFlexiblePeriod = !p.availableFrom && !p.availableUntil;
                  const isNoPassingGrade =
                    p.mode === "practice" &&
                    p.twkPassingGrade === 0 &&
                    p.tiuPassingGrade === 0 &&
                    p.tkpPassingGrade === 0;
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="font-medium">{p.title}</div>
                        <div className="text-xs text-muted-foreground">
                          /{p.slug} · {formatMinutesLabel(p.durationMinutes)}
                        </div>
                      </TableCell>
                      <TableCell>
                        {p.mode === "practice" ? (
                          <Badge variant="secondary">
                            <BookOpenCheckIcon data-icon="inline-start" />
                            Latihan
                          </Badge>
                        ) : (
                          <Badge>Tryout SKD</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.status === "published"
                              ? "default"
                              : p.status === "archived"
                                ? "outline"
                                : "secondary"
                          }
                          className="capitalize"
                        >
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {isFlexiblePeriod ? (
                          <span>Fleksibel</span>
                        ) : (
                          <>
                            <div>Mulai: {formatDateTimeId(p.availableFrom)}</div>
                            <div>Tutup: {formatDateTimeId(p.availableUntil)}</div>
                          </>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {p.questionCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {p.attemptCount}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {isNoPassingGrade ? (
                          <span className="text-muted-foreground">Tanpa PG</span>
                        ) : (
                          `${p.twkPassingGrade} / ${p.tiuPassingGrade} / ${p.tkpPassingGrade}`
                        )}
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
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => setTargetPkg(p)}
                            aria-label={`Hapus paket ${p.title}`}
                          >
                            <Trash2Icon className="text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AlertDialog
        open={Boolean(targetPkg)}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) setTargetPkg(null);
        }}
      >
        <AlertDialogContent>
          {targetPkg && targetPkg.attemptCount > 0 ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Paket Tidak Dapat Dihapus</AlertDialogTitle>
                <AlertDialogDescription>
                  Paket soal <strong>{targetPkg.title}</strong> sudah memiliki{" "}
                  <strong>{targetPkg.attemptCount} riwayat peserta</strong>
                  {targetPkg.inProgressCount > 0
                    ? ` (${targetPkg.inProgressCount} sedang mengerjakan)`
                    : ""}
                  . Menghapus paket permanen akan memutus relasi data peserta dan
                  riwayat nilai
                  {targetPkg.mode === "tryout_skd" ? (
                    <>
                      , menghilangkan leaderboard, serta dapat membuka pembahasan
                      lebih awal bila menggunakan kebijakan <em>after_period_end</em>
                    </>
                  ) : null}
                  .
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Alert>
                <ArchiveIcon />
                <AlertTitle>Rekomendasi Aman: Arsipkan Paket</AlertTitle>
                <AlertDescription>
                  Mengarsipkan akan menyembunyikan paket soal dari daftar peserta
                  sementara seluruh nilai, pembahasan
                  {targetPkg.mode === "tryout_skd" ? ", dan leaderboard" : ""} tetap
                  utuh.
                </AlertDescription>
              </Alert>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSubmitting}>Tutup</AlertDialogCancel>
                {targetPkg.status !== "archived" && (
                  <AlertDialogAction
                    disabled={isSubmitting}
                    onClick={() => submitIntent("archive", targetPkg.id)}
                  >
                    {isSubmitting ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <ArchiveIcon data-icon="inline-start" />
                    )}
                    Arsipkan Paket
                  </AlertDialogAction>
                )}
              </AlertDialogFooter>
            </>
          ) : targetPkg ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Hapus Paket Soal?</AlertDialogTitle>
                <AlertDialogDescription>
                  Paket soal <strong>{targetPkg.title}</strong> (/{targetPkg.slug}) akan
                  dihapus secara permanen.{" "}
                  {targetPkg.questionCount > 0 ? (
                    <>
                      Sebanyak <strong>{targetPkg.questionCount} soal</strong> di
                      dalamnya hanya akan dilepas dari paket ini —{" "}
                      <strong>Bank Soal tetap aman</strong> dan tidak ikut terhapus.
                    </>
                  ) : (
                    <>Paket ini belum memiliki soal maupun peserta.</>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {targetPkg.status === "published" && (
                <Alert variant="destructive">
                  <AlertTriangleIcon />
                  <AlertTitle>Paket Masih Berstatus Published</AlertTitle>
                  <AlertDescription>
                    Paket ini sedang tampil ke peserta. Setelah dihapus, halaman
                    paket soal tidak akan dapat diakses lagi.
                  </AlertDescription>
                </Alert>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSubmitting}>Batal</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={isSubmitting}
                  onClick={() => submitIntent("delete", targetPkg.id)}
                >
                  {isSubmitting ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Trash2Icon data-icon="inline-start" />
                  )}
                  Hapus Permanen
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
