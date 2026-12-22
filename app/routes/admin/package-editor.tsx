import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { asc, eq } from "drizzle-orm";
import type { Route } from "./+types/package-editor";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examPackages, packageQuestions, questions } from "~/db/schema";
import { CPNS_DEFAULTS, type PackageStatus, type RevealPolicy } from "~/lib/cpns-rules";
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
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { AlertCircleIcon, ArrowLeftIcon, SaveIcon } from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [
    { title: `${loaderData?.existing ? "Edit Paket" : "Buat Paket"} — Admin Falah ASN` },
  ];
}

function toLocalDatetimeInput(date: Date | null): string {
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function loader({ params }: Route.LoaderArgs) {
  const allQuestions = await db
    .select({
      id: questions.id,
      category: questions.category,
      subtopic: questions.subtopic,
      difficulty: questions.difficulty,
      stem: questions.stem,
    })
    .from(questions)
    .where(eq(questions.isActive, true))
    .orderBy(asc(questions.category), asc(questions.subtopic));

  if (!params.id) {
    return {
      existing: null,
      selectedIds: [] as string[],
      allQuestions,
    };
  }

  const existing = await db.query.examPackages.findFirst({ where: { id: params.id } });
  if (!existing) throw data("Paket tidak ditemukan.", { status: 404 });

  const links = await db
    .select({ questionId: packageQuestions.questionId })
    .from(packageQuestions)
    .where(eq(packageQuestions.packageId, existing.id))
    .orderBy(asc(packageQuestions.position));

  return {
    existing: {
      ...existing,
      availableFromInput: toLocalDatetimeInput(existing.availableFrom),
      availableUntilInput: toLocalDatetimeInput(existing.availableUntil),
    },
    selectedIds: links.map((l) => l.questionId),
    allQuestions,
  };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const formData = await request.formData();

  const title = String(formData.get("title") ?? "").trim();
  const slug = String(formData.get("slug") ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "");
  const description = String(formData.get("description") ?? "").trim();
  const status = String(formData.get("status") ?? "draft") as PackageStatus;
  const durationMinutes = Math.max(5, Number(formData.get("durationMinutes") ?? 100));
  const twkPassingGrade = Math.max(0, Number(formData.get("twkPassingGrade") ?? 65));
  const tiuPassingGrade = Math.max(0, Number(formData.get("tiuPassingGrade") ?? 80));
  const tkpPassingGrade = Math.max(0, Number(formData.get("tkpPassingGrade") ?? 166));
  const rawFrom = String(formData.get("availableFrom") ?? "").trim();
  const rawUntil = String(formData.get("availableUntil") ?? "").trim();
  const availableFrom = rawFrom ? new Date(rawFrom) : null;
  const availableUntil = rawUntil ? new Date(rawUntil) : null;
  const enforceHardCutoff = formData.get("enforceHardCutoff") === "true";
  const shuffleQuestions = formData.get("shuffleQuestions") === "true";
  const shuffleOptions = formData.get("shuffleOptions") === "true";
  const enableAntiCheat = formData.get("enableAntiCheat") === "true";
  const maxTabSwitches = Math.max(1, Number(formData.get("maxTabSwitches") ?? 5));
  const revealExplanationPolicy = String(
    formData.get("revealExplanationPolicy") ?? "after_submit",
  ) as RevealPolicy;

  const selectedIds = formData
    .getAll("questionIds")
    .map((v) => String(v))
    .filter(Boolean);

  if (!title || !slug) {
    return data({ error: "Judul dan slug paket wajib diisi." }, { status: 400 });
  }
  if (availableFrom && availableUntil && availableUntil <= availableFrom) {
    return data(
      { error: "Tanggal akhir periode harus lebih besar dari tanggal mulai." },
      { status: 400 },
    );
  }

  const values = {
    slug,
    title,
    description: description || "Paket simulasi SKD CPNS.",
    mode: "tryout_skd" as const,
    status,
    durationMinutes,
    twkPassingGrade,
    tiuPassingGrade,
    tkpPassingGrade,
    availableFrom,
    availableUntil,
    enforceHardCutoff,
    shuffleQuestions,
    shuffleOptions,
    enableAntiCheat,
    maxTabSwitches,
    revealExplanationPolicy,
  };

  let packageId = params.id;
  if (packageId) {
    await db.update(examPackages).set(values).where(eq(examPackages.id, packageId));
  } else {
    const [created] = await db
      .insert(examPackages)
      .values({ ...values, createdById: user.id })
      .returning({ id: examPackages.id });
    packageId = created.id;
  }

  await db.transaction(async (tx) => {
    await tx.delete(packageQuestions).where(eq(packageQuestions.packageId, packageId!));
    if (selectedIds.length > 0) {
      await tx.insert(packageQuestions).values(
        selectedIds.map((qid, idx) => ({
          packageId: packageId!,
          questionId: qid,
          position: idx + 1,
        })),
      );
    }
  });

  return redirect("/admin/packages");
}

export default function PackageEditorPage({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { existing, selectedIds: initialSelected, allQuestions } = loaderData;
  const navigation = useNavigation();
  const isSaving = navigation.state === "submitting";

  const [status, setStatus] = useState<PackageStatus>(existing?.status ?? "published");
  const [revealPolicy, setRevealPolicy] = useState<RevealPolicy>(
    existing?.revealExplanationPolicy ?? "after_submit",
  );
  const [enforceHardCutoff, setEnforceHardCutoff] = useState(
    existing?.enforceHardCutoff ?? true,
  );
  const [shuffleQuestions, setShuffleQuestions] = useState(
    existing?.shuffleQuestions ?? true,
  );
  const [shuffleOptions, setShuffleOptions] = useState(existing?.shuffleOptions ?? true);
  const [enableAntiCheat, setEnableAntiCheat] = useState(
    existing?.enableAntiCheat ?? true,
  );
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initialSelected));

  const togglePick = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const pickedCounts = {
    TWK: allQuestions.filter((q) => q.category === "TWK" && picked.has(q.id)).length,
    TIU: allQuestions.filter((q) => q.category === "TIU" && picked.has(q.id)).length,
    TKP: allQuestions.filter((q) => q.category === "TKP" && picked.has(q.id)).length,
  };

  const statusItems = [
    { label: "Draft", value: "draft" },
    { label: "Published (Tampil ke Peserta)", value: "published" },
    { label: "Archived", value: "archived" },
  ];
  const revealItems = [
    { label: "Langsung setelah peserta submit", value: "after_submit" },
    { label: "Setelah periode tryout berakhir", value: "after_period_end" },
  ];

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

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {existing ? "Edit Paket Tryout" : "Buat Paket Tryout Baru"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Konfigurasi periode, passing grade dinamis sesuai KepmenPANRB, kebijakan pembahasan, dan pemilihan soal.
        </p>
      </div>

      {actionData?.error && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Menyimpan Paket</AlertTitle>
          <AlertDescription>{actionData.error}</AlertDescription>
        </Alert>
      )}

      <Form method="post" className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="revealExplanationPolicy" value={revealPolicy} />
        <input type="hidden" name="enforceHardCutoff" value={String(enforceHardCutoff)} />
        <input type="hidden" name="shuffleQuestions" value={String(shuffleQuestions)} />
        <input type="hidden" name="shuffleOptions" value={String(shuffleOptions)} />
        <input type="hidden" name="enableAntiCheat" value={String(enableAntiCheat)} />
        {Array.from(picked).map((id) => (
          <input key={id} type="hidden" name="questionIds" value={id} />
        ))}

        <div className="flex flex-col gap-6 xl:col-span-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Informasi &amp; Jadwal</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="title">Judul Paket</FieldLabel>
                  <Input
                    id="title"
                    name="title"
                    required
                    defaultValue={existing?.title ?? ""}
                    placeholder="Tryout SKD Nasional Batch 3"
                  />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="slug">Slug URL</FieldLabel>
                    <Input
                      id="slug"
                      name="slug"
                      required
                      defaultValue={existing?.slug ?? ""}
                      placeholder="tryout-skd-batch-3"
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Status Publikasi</FieldLabel>
                    <Select
                      items={statusItems}
                      value={status}
                      onValueChange={(v) => setStatus((v as PackageStatus) ?? "draft")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {statusItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="description">Deskripsi</FieldLabel>
                  <Textarea
                    id="description"
                    name="description"
                    rows={3}
                    defaultValue={existing?.description ?? ""}
                  />
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="availableFrom">Mulai Periode</FieldLabel>
                    <Input
                      id="availableFrom"
                      name="availableFrom"
                      type="datetime-local"
                      defaultValue={existing?.availableFromInput ?? ""}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="availableUntil">Akhir Periode</FieldLabel>
                    <Input
                      id="availableUntil"
                      name="availableUntil"
                      type="datetime-local"
                      defaultValue={existing?.availableUntilInput ?? ""}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Field>
                    <FieldLabel htmlFor="durationMinutes">Durasi (mnt)</FieldLabel>
                    <Input
                      id="durationMinutes"
                      name="durationMinutes"
                      type="number"
                      min={5}
                      defaultValue={existing?.durationMinutes ?? CPNS_DEFAULTS.durationMinutes}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="twkPassingGrade">PG TWK</FieldLabel>
                    <Input
                      id="twkPassingGrade"
                      name="twkPassingGrade"
                      type="number"
                      defaultValue={existing?.twkPassingGrade ?? CPNS_DEFAULTS.twkPassingGrade}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="tiuPassingGrade">PG TIU</FieldLabel>
                    <Input
                      id="tiuPassingGrade"
                      name="tiuPassingGrade"
                      type="number"
                      defaultValue={existing?.tiuPassingGrade ?? CPNS_DEFAULTS.tiuPassingGrade}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="tkpPassingGrade">PG TKP</FieldLabel>
                    <Input
                      id="tkpPassingGrade"
                      name="tkpPassingGrade"
                      type="number"
                      defaultValue={existing?.tkpPassingGrade ?? CPNS_DEFAULTS.tkpPassingGrade}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel>Kebijakan Pembukaan Pembahasan</FieldLabel>
                  <Select
                    items={revealItems}
                    value={revealPolicy}
                    onValueChange={(v) =>
                      setRevealPolicy((v as RevealPolicy) ?? "after_submit")
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {revealItems.map((i) => (
                          <SelectItem key={i.value} value={i.value}>
                            {i.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pengaturan Keamanan &amp; Pengacakan</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field orientation="horizontal" className="justify-between">
                  <div className="flex flex-col">
                    <FieldLabel>Batasi Waktu Saat Mepet Akhir Periode</FieldLabel>
                    <FieldDescription>
                      <code>endsAt = min(startedAt + durasi, availableUntil)</code>
                    </FieldDescription>
                  </div>
                  <Switch
                    checked={enforceHardCutoff}
                    onCheckedChange={setEnforceHardCutoff}
                  />
                </Field>
                <Field orientation="horizontal" className="justify-between">
                  <FieldLabel>Acak Urutan Soal per Peserta</FieldLabel>
                  <Switch
                    checked={shuffleQuestions}
                    onCheckedChange={setShuffleQuestions}
                  />
                </Field>
                <Field orientation="horizontal" className="justify-between">
                  <FieldLabel>Acak Urutan Opsi A–E</FieldLabel>
                  <Switch checked={shuffleOptions} onCheckedChange={setShuffleOptions} />
                </Field>
                <Field orientation="horizontal" className="justify-between">
                  <div className="flex flex-col">
                    <FieldLabel>Aktifkan Pemantauan Pindah Tab</FieldLabel>
                    <FieldDescription>
                      Non-destruktif: memberi peringatan &amp; menandai bila &gt; batas.
                    </FieldDescription>
                  </div>
                  <Switch checked={enableAntiCheat} onCheckedChange={setEnableAntiCheat} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="maxTabSwitches">Batas Peringatan Pindah Tab</FieldLabel>
                  <Input
                    id="maxTabSwitches"
                    name="maxTabSwitches"
                    type="number"
                    min={1}
                    defaultValue={existing?.maxTabSwitches ?? CPNS_DEFAULTS.defaultMaxTabSwitches}
                    className="w-28 tabular-nums"
                  />
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        </div>

        {/* Right: Question Picker */}
        <div className="flex flex-col gap-4 xl:col-span-6">
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Pilih Soal Paket ({picked.size} dipilih)
                  </CardTitle>
                  <CardDescription>
                    TWK {pickedCounts.TWK} · TIU {pickedCounts.TIU} · TKP {pickedCounts.TKP}
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPicked(
                      picked.size === allQuestions.length
                        ? new Set()
                        : new Set(allQuestions.map((q) => q.id)),
                    )
                  }
                >
                  {picked.size === allQuestions.length ? "Kosongkan" : "Pilih Semua"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex max-h-[540px] flex-col gap-2 overflow-y-auto">
              {allQuestions.map((q) => {
                const checked = picked.has(q.id);
                return (
                  <label
                    key={q.id}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/40"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => togglePick(q.id)}
                      className="mt-0.5"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">{q.category}</Badge>
                        <span className="text-xs text-muted-foreground">{q.subtopic}</span>
                      </div>
                      <p className="line-clamp-2 text-xs text-foreground">{q.stem}</p>
                    </div>
                  </label>
                );
              })}
            </CardContent>
          </Card>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              type="button"
              render={<Link to="/admin/packages" />}
              nativeButton={false}
            >
              Batal
            </Button>
            <Button type="submit" size="lg" disabled={isSaving}>
              {isSaving ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <SaveIcon data-icon="inline-start" />
              )}
              {isSaving ? "Menyimpan..." : "Simpan Paket Tryout"}
            </Button>
          </div>
        </div>
      </Form>
    </div>
  );
}
