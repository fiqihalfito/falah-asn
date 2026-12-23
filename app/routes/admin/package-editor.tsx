import { useEffect, useMemo, useRef, useState } from "react";
import {
  data,
  Form,
  Link,
  redirect,
  useFetcher,
  useNavigation,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Route } from "./+types/package-editor";
import type {
  AutoPickApiResponse,
  QuestionSearchResponse,
  QuestionSummary,
} from "./package-questions-api";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examPackages, packageQuestions, questions } from "~/db/schema";
import {
  CPNS_DEFAULTS,
  CPNS_SUBTOPICS,
  DIFFICULTY_LABELS,
  QUESTION_CATEGORIES,
  SKD_QUOTAS,
  sortQuestionIdsByCategory,
  validateSkdPackageComposition,
  type AutoPickSkdResult,
  type DifficultyPreference,
  type PackageStatus,
  type QuestionCategory,
  type RevealPolicy,
} from "~/lib/cpns-rules";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Progress } from "~/components/ui/progress";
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
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  InfoIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [
    { title: `${loaderData?.existing ? "Edit Paket" : "Buat Paket"} — Admin Falah ASN` },
  ];
}

export function shouldRevalidate({
  formAction,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formAction?.includes("/admin/packages/questions-api")) {
    return false;
  }
  return defaultShouldRevalidate;
}

function toLocalDatetimeInput(date: Date | null): string {
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function loader({ params }: Route.LoaderArgs) {
  const stockRows = await db
    .select({
      category: questions.category,
      count: sql<number>`count(*)::int`,
    })
    .from(questions)
    .where(eq(questions.isActive, true))
    .groupBy(questions.category);

  const stockCounts: Record<QuestionCategory, number> = {
    TWK: 0,
    TIU: 0,
    TKP: 0,
  };
  for (const row of stockRows) {
    stockCounts[row.category] = row.count;
  }
  const totalActiveQuestions = stockCounts.TWK + stockCounts.TIU + stockCounts.TKP;

  if (!params.id) {
    return {
      existing: null,
      selectedQuestions: [] as QuestionSummary[],
      stockCounts,
      totalActiveQuestions,
    };
  }

  const existing = await db.query.examPackages.findFirst({ where: { id: params.id } });
  if (!existing) throw data("Paket tidak ditemukan.", { status: 404 });

  const selectedRows = await db
    .select({
      id: questions.id,
      category: questions.category,
      subtopic: questions.subtopic,
      difficulty: questions.difficulty,
      stem: questions.stem,
    })
    .from(packageQuestions)
    .innerJoin(questions, eq(packageQuestions.questionId, questions.id))
    .where(and(eq(packageQuestions.packageId, existing.id), eq(questions.isActive, true)))
    .orderBy(asc(packageQuestions.position));

  const usageMap = new Map<string, number>();
  if (selectedRows.length > 0) {
    const selectedIds = selectedRows.map((r) => r.id);
    const usageRows = await db
      .select({
        questionId: packageQuestions.questionId,
        usageCount: sql<number>`count(*)::int`,
      })
      .from(packageQuestions)
      .where(
        and(
          inArray(packageQuestions.questionId, selectedIds),
          ne(packageQuestions.packageId, existing.id),
        ),
      )
      .groupBy(packageQuestions.questionId);

    for (const row of usageRows) {
      usageMap.set(row.questionId, row.usageCount);
    }
  }

  const selectedQuestions: QuestionSummary[] = selectedRows.map((r) => ({
    ...r,
    otherPackageCount: usageMap.get(r.id) ?? 0,
  }));

  return {
    existing: {
      ...existing,
      availableFromInput: toLocalDatetimeInput(existing.availableFrom),
      availableUntilInput: toLocalDatetimeInput(existing.availableUntil),
    },
    selectedQuestions,
    stockCounts,
    totalActiveQuestions,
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
  const uniqueSelectedIds = Array.from(new Set(selectedIds));

  if (!title || !slug) {
    return data({ error: "Judul dan slug paket wajib diisi." }, { status: 400 });
  }
  if (availableFrom && availableUntil && availableUntil <= availableFrom) {
    return data(
      { error: "Tanggal akhir periode harus lebih besar dari tanggal mulai." },
      { status: 400 },
    );
  }

  const counts: Record<QuestionCategory, number> = { TWK: 0, TIU: 0, TKP: 0 };
  const questionById = new Map<string, { category: QuestionCategory }>();

  if (uniqueSelectedIds.length > 0) {
    const dbQuestions = await db
      .select({ id: questions.id, category: questions.category })
      .from(questions)
      .where(and(inArray(questions.id, uniqueSelectedIds), eq(questions.isActive, true)));

    for (const row of dbQuestions) {
      questionById.set(row.id, { category: row.category });
      counts[row.category]++;
    }
  }

  const validation = validateSkdPackageComposition(counts, status);
  if (!validation.valid) {
    return data({ error: validation.message }, { status: 400 });
  }

  const orderedQuestionIds = sortQuestionIdsByCategory(uniqueSelectedIds, questionById);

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
    if (orderedQuestionIds.length > 0) {
      await tx.insert(packageQuestions).values(
        orderedQuestionIds.map((qid, idx) => ({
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
  const {
    existing,
    selectedQuestions: initialSelectedQuestions,
    stockCounts,
    totalActiveQuestions,
  } = loaderData;
  const navigation = useNavigation();
  const isSaving = navigation.state === "submitting";
  const autoPickFetcher = useFetcher<AutoPickApiResponse>();
  const isAutoPicking = autoPickFetcher.state !== "idle";
  const lastAppliedAutoPickRef = useRef<AutoPickApiResponse | undefined>(undefined);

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
  const [selectedQuestions, setSelectedQuestions] = useState<QuestionSummary[]>(
    initialSelectedQuestions,
  );

  // Auto-builder preferences & feedback
  const [avoidUsed, setAvoidUsed] = useState(true);
  const [difficultyPref, setDifficultyPref] = useState<DifficultyPreference>("balanced");
  const [lastAutoPick, setLastAutoPick] = useState<AutoPickSkdResult | null>(null);
  const [autoPickError, setAutoPickError] = useState<string | null>(null);

  // Selected list collapse (hidden by default) & filter
  const [showSelectedList, setShowSelectedList] = useState(false);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<"ALL" | QuestionCategory>(
    "ALL",
  );

  // On-demand Bank Soal picker dialog
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (autoPickFetcher.state !== "idle") return;
    const payload = autoPickFetcher.data;
    if (!payload || payload === lastAppliedAutoPickRef.current) return;
    lastAppliedAutoPickRef.current = payload;

    if (payload.ok) {
      setSelectedQuestions(payload.selectedQuestions);
      setLastAutoPick(payload.result);
      setAutoPickError(null);
    } else {
      setAutoPickError(payload.error);
    }
  }, [autoPickFetcher.state, autoPickFetcher.data]);

  const selectedMap = useMemo(
    () => new Map(selectedQuestions.map((q) => [q.id, q])),
    [selectedQuestions],
  );

  const pickedIds = useMemo(
    () => new Set(selectedQuestions.map((q) => q.id)),
    [selectedQuestions],
  );

  const pickedCounts = useMemo<Record<QuestionCategory, number>>(() => {
    const counts: Record<QuestionCategory, number> = { TWK: 0, TIU: 0, TKP: 0 };
    for (const q of selectedQuestions) {
      counts[q.category]++;
    }
    return counts;
  }, [selectedQuestions]);

  const orderedPickedIds = useMemo(
    () => sortQuestionIdsByCategory(pickedIds, selectedMap),
    [pickedIds, selectedMap],
  );

  const orderedSelectedQuestions = useMemo(
    () =>
      orderedPickedIds
        .map((id) => selectedMap.get(id))
        .filter((q): q is QuestionSummary => Boolean(q)),
    [orderedPickedIds, selectedMap],
  );

  const visibleSelectedQuestions = useMemo(() => {
    if (selectedCategoryFilter === "ALL") return orderedSelectedQuestions;
    return orderedSelectedQuestions.filter((q) => q.category === selectedCategoryFilter);
  }, [orderedSelectedQuestions, selectedCategoryFilter]);

  const isExactSkd =
    pickedCounts.TWK === SKD_QUOTAS.TWK &&
    pickedCounts.TIU === SKD_QUOTAS.TIU &&
    pickedCounts.TKP === SKD_QUOTAS.TKP;

  const compositionValidation = validateSkdPackageComposition(pickedCounts, status);

  const togglePick = (target: QuestionSummary) => {
    setSelectedQuestions((prev) => {
      if (prev.some((q) => q.id === target.id)) {
        return prev.filter((q) => q.id !== target.id);
      }
      const currentCategoryCount = prev.filter((q) => q.category === target.category).length;
      if (currentCategoryCount >= SKD_QUOTAS[target.category]) {
        return prev;
      }
      return [...prev, target];
    });
  };

  const removeQuestion = (id: string) => {
    setSelectedQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const submitAutoPick = (
    mode: "all" | "fill_missing" | "fill_category" | "regenerate_category",
    category?: QuestionCategory,
  ) => {
    setAutoPickError(null);
    const formData = new FormData();
    formData.set("mode", mode);
    if (category) formData.set("category", category);
    if (existing?.id) formData.set("packageId", existing.id);
    formData.set("avoidUsed", String(avoidUsed));
    formData.set("difficultyPref", difficultyPref);
    formData.set("existingSelectedIds", JSON.stringify(orderedPickedIds));

    autoPickFetcher.submit(formData, {
      method: "post",
      action: "/admin/packages/questions-api",
    });
  };

  const handleAutoBuildAll = () => submitAutoPick("all");
  const handleFillMissingAll = () => submitAutoPick("fill_missing");
  const handleFillCategory = (cat: QuestionCategory) => submitAutoPick("fill_category", cat);
  const handleRegenerateCategory = (cat: QuestionCategory) =>
    submitAutoPick("regenerate_category", cat);

  const handleResetCategory = (cat: QuestionCategory) => {
    setSelectedQuestions((prev) => prev.filter((q) => q.category !== cat));
    setLastAutoPick(null);
    setAutoPickError(null);
  };

  const handleClearAll = () => {
    setSelectedQuestions([]);
    setLastAutoPick(null);
    setAutoPickError(null);
  };

  const shortfallEntries = useMemo(() => {
    if (!lastAutoPick) return [];
    return QUESTION_CATEGORIES.filter(
      (cat) => (lastAutoPick.shortfalls[cat] ?? 0) > 0,
    ).map(
      (cat) =>
        `${cat} kurang ${lastAutoPick.shortfalls[cat]} soal (stok ${stockCounts[cat]}/${SKD_QUOTAS[cat]})`,
    );
  }, [lastAutoPick, stockCounts]);

  const statusItems = [
    { label: "Draft", value: "draft" },
    { label: "Published (Tampil ke Peserta)", value: "published" },
    { label: "Archived", value: "archived" },
  ];
  const revealItems = [
    { label: "Langsung setelah peserta submit", value: "after_submit" },
    { label: "Setelah periode tryout berakhir", value: "after_period_end" },
  ];
  const difficultyItems = [
    { label: "Campur / Merata", value: "balanced" },
    { label: "Prioritas Mudah", value: "mudah" },
    { label: "Prioritas Sedang", value: "sedang" },
    { label: "Prioritas Sulit", value: "sulit" },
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
          Konfigurasi periode, passing grade dinamis sesuai KepmenPANRB, kebijakan pembahasan, dan penyusunan soal otomatis standar SKD (30 TWK · 35 TIU · 45 TKP).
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
        {orderedPickedIds.map((id) => (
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

        {/* Right: Auto-Builder & Question Picker */}
        <div className="flex flex-col gap-4 xl:col-span-6">
          <Card className="flex flex-col">
            <CardHeader className="gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Penyusunan Soal Standar SKD ({selectedQuestions.length}/{CPNS_DEFAULTS.totalQuestions})
                  </CardTitle>
                  <CardDescription>
                    Batas resmi: TWK {SKD_QUOTAS.TWK} · TIU {SKD_QUOTAS.TIU} · TKP {SKD_QUOTAS.TKP} (urutan tersimpan otomatis TWK → TIU → TKP)
                  </CardDescription>
                </div>
                <Badge variant={isExactSkd ? "default" : "secondary"}>
                  {isExactSkd ? (
                    <>
                      <CheckCircle2Icon data-icon="inline-start" />
                      Sesuai Standar SKD
                    </>
                  ) : (
                    `Kurang ${Math.max(0, CPNS_DEFAULTS.totalQuestions - selectedQuestions.length)} soal`
                  )}
                </Badge>
              </div>

              {/* 3 Category Progress Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {QUESTION_CATEGORIES.map((cat) => {
                  const count = pickedCounts[cat];
                  const quota = SKD_QUOTAS[cat];
                  const stock = stockCounts[cat];
                  const pct = Math.min(100, Math.round((count / quota) * 100));
                  const isFull = count >= quota;
                  return (
                    <div
                      key={cat}
                      className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold">{cat}</span>
                        <span className="text-xs font-medium tabular-nums text-muted-foreground">
                          {count}/{quota}
                        </span>
                      </div>
                      <Progress value={pct} />
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Stok: {stock}</span>
                        {stock < quota ? (
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            Kurang {quota - stock}
                          </span>
                        ) : isFull ? (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            Penuh
                          </span>
                        ) : (
                          <span>Sisa {quota - count}</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={isFull || stock === 0 || isAutoPicking}
                          onClick={() => handleFillCategory(cat)}
                        >
                          Lengkapi
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={stock === 0 || isAutoPicking}
                          onClick={() => handleRegenerateCategory(cat)}
                        >
                          <RefreshCwIcon data-icon="inline-start" />
                          Acak
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={count === 0 || isAutoPicking}
                          onClick={() => handleResetCategory(cat)}
                        >
                          Reset
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Auto-pick Preferences & Primary Actions */}
              <div className="flex flex-col gap-3 rounded-lg border bg-background p-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <Switch
                      id="avoidUsed"
                      checked={avoidUsed}
                      onCheckedChange={setAvoidUsed}
                    />
                    <label
                      htmlFor="avoidUsed"
                      className="cursor-pointer text-xs leading-snug text-foreground"
                    >
                      Prioritaskan soal yang belum dipakai paket lain
                    </label>
                  </div>
                  <div className="w-full sm:w-44">
                    <Select
                      items={difficultyItems}
                      value={difficultyPref}
                      onValueChange={(v) =>
                        setDifficultyPref((v as DifficultyPreference) ?? "balanced")
                      }
                    >
                      <SelectTrigger className="w-full" size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {difficultyItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAutoBuildAll}
                    disabled={totalActiveQuestions === 0 || isAutoPicking}
                  >
                    {isAutoPicking ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <SparklesIcon data-icon="inline-start" />
                    )}
                    {isAutoPicking
                      ? "Menyusun..."
                      : `Otomatis Susun ${CPNS_DEFAULTS.totalQuestions} Soal`}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isExactSkd || totalActiveQuestions === 0 || isAutoPicking}
                    onClick={handleFillMissingAll}
                  >
                    <RotateCcwIcon data-icon="inline-start" />
                    Lengkapi Kekurangan
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={selectedQuestions.length === 0 || isAutoPicking}
                    onClick={handleClearAll}
                  >
                    <Trash2Icon data-icon="inline-start" />
                    Kosongkan
                  </Button>
                </div>
              </div>

              {/* Feedback Alerts after Auto-pick */}
              {autoPickError && (
                <Alert variant="destructive">
                  <AlertCircleIcon />
                  <AlertTitle>Gagal Menyusun Soal Otomatis</AlertTitle>
                  <AlertDescription>{autoPickError}</AlertDescription>
                </Alert>
              )}

              {shortfallEntries.length > 0 && (
                <Alert variant="destructive">
                  <AlertTriangleIcon />
                  <AlertTitle>Stok Bank Soal Belum Mencukupi</AlertTitle>
                  <AlertDescription>
                    {shortfallEntries.join(" · ")}. Tambahkan soal baru di Bank Soal atau simpan paket sebagai <strong>Draft</strong> sementara.
                  </AlertDescription>
                </Alert>
              )}

              {lastAutoPick && avoidUsed && lastAutoPick.reusedCount > 0 && (
                <Alert>
                  <InfoIcon />
                  <AlertTitle>Menggunakan Fallback Soal Lama</AlertTitle>
                  <AlertDescription>
                    Sebanyak <strong>{lastAutoPick.reusedCount}</strong> soal terpilih sudah pernah dipakai di paket lain karena stok soal baru belum cukup untuk mengisi seluruh subtopik.
                  </AlertDescription>
                </Alert>
              )}

              {/* Compact Actions: On-demand Picker Dialog & Collapsible Selected List */}
              <div className="flex flex-col gap-2 border-t pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPickerOpen(true)}
                  >
                    <SearchIcon data-icon="inline-start" />
                    Pilih / Tukar dari Bank Soal
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSelectedList((prev) => !prev)}
                  >
                    {showSelectedList ? (
                      <ChevronUpIcon data-icon="inline-start" />
                    ) : (
                      <ChevronDownIcon data-icon="inline-start" />
                    )}
                    {showSelectedList
                      ? "Sembunyikan Soal Terpilih"
                      : `Lihat Soal Terpilih (${selectedQuestions.length})`}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Total bank soal aktif: {totalActiveQuestions.toLocaleString("id-ID")} soal. Daftar soal disembunyikan secara default agar halaman tetap ringan.
                </p>
              </div>
            </CardHeader>

            {showSelectedList && (
              <CardContent className="flex flex-col gap-3 border-t pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {(["ALL", ...QUESTION_CATEGORIES] as const).map((cat) => {
                      const catCount =
                        cat === "ALL" ? selectedQuestions.length : pickedCounts[cat];
                      return (
                        <Button
                          key={cat}
                          type="button"
                          size="xs"
                          variant={selectedCategoryFilter === cat ? "default" : "outline"}
                          onClick={() => setSelectedCategoryFilter(cat)}
                        >
                          {cat === "ALL" ? `Semua (${catCount})` : `${cat} (${catCount})`}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex max-h-[420px] flex-col gap-2 overflow-y-auto pr-1">
                  {visibleSelectedQuestions.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                      {selectedQuestions.length === 0
                        ? "Belum ada soal terpilih. Gunakan tombol Otomatis Susun atau Pilih dari Bank Soal."
                        : "Tidak ada soal terpilih pada kategori ini."}
                    </div>
                  ) : (
                    visibleSelectedQuestions.map((q, index) => (
                      <div
                        key={q.id}
                        className="flex items-start gap-3 rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm"
                      >
                        <span className="mt-0.5 w-6 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                          {index + 1}.
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary">{q.category}</Badge>
                            <Badge variant="outline">{DIFFICULTY_LABELS[q.difficulty]}</Badge>
                            <span className="text-xs text-muted-foreground">{q.subtopic}</span>
                            {q.otherPackageCount > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] text-muted-foreground"
                              >
                                Dipakai {q.otherPackageCount} paket
                              </Badge>
                            )}
                          </div>
                          <p className="line-clamp-2 text-xs text-foreground">{q.stem}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                          aria-label="Hapus soal dari paket"
                          onClick={() => removeQuestion(q.id)}
                        >
                          <XIcon />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            )}
          </Card>

          {status === "published" && !compositionValidation.valid && (
            <Alert variant="destructive">
              <AlertTriangleIcon />
              <AlertTitle>Paket Belum Siap Dipublikasikan</AlertTitle>
              <AlertDescription>{compositionValidation.message}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              type="button"
              render={<Link to="/admin/packages" />}
              nativeButton={false}
            >
              Batal
            </Button>
            <Button type="submit" size="lg" disabled={isSaving || isAutoPicking}>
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

      <QuestionBankPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        packageId={existing?.id}
        pickedIds={pickedIds}
        pickedCounts={pickedCounts}
        onTogglePick={togglePick}
      />
    </div>
  );
}

interface QuestionBankPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  packageId?: string;
  pickedIds: ReadonlySet<string>;
  pickedCounts: Record<QuestionCategory, number>;
  onTogglePick: (question: QuestionSummary) => void;
}

function QuestionBankPickerDialog({
  open,
  onOpenChange,
  packageId,
  pickedIds,
  pickedCounts,
  onTogglePick,
}: QuestionBankPickerDialogProps) {
  const fetcher = useFetcher<QuestionSearchResponse>();
  const [category, setCategory] = useState<"ALL" | QuestionCategory>("ALL");
  const [subtopic, setSubtopic] = useState<string>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery((prev) => {
        const next = searchInput.trim();
        if (prev !== next) {
          setPage(1);
        }
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams();
    if (packageId) params.set("packageId", packageId);
    if (category !== "ALL") params.set("category", category);
    if (subtopic !== "ALL") params.set("subtopic", subtopic);
    if (debouncedQuery) params.set("q", debouncedQuery);
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    fetcher.load(`/admin/packages/questions-api?${params.toString()}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, packageId, category, subtopic, debouncedQuery, page]);

  const availableSubtopics = useMemo(() => {
    if (category === "ALL") {
      return [...CPNS_SUBTOPICS.TWK, ...CPNS_SUBTOPICS.TIU, ...CPNS_SUBTOPICS.TKP];
    }
    return [...CPNS_SUBTOPICS[category]];
  }, [category]);

  const subtopicItems = useMemo(
    () => [
      { label: "Semua Subtopik", value: "ALL" },
      ...availableSubtopics.map((s) => ({ label: s, value: s })),
    ],
    [availableSubtopics],
  );

  const isLoading = fetcher.state === "loading";
  const result = fetcher.data;
  const items = result?.items ?? [];
  const total = result?.total ?? 0;
  const totalPages = result?.totalPages ?? 1;
  const currentPage = result?.page ?? page;
  const rangeStart = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, currentPage * pageSize);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl">
        <DialogHeader className="gap-2 pr-8">
          <DialogTitle>Pilih Soal dari Bank Soal</DialogTitle>
          <DialogDescription>
            Cari dan pilih soal secara bertahap. Checkbox terkunci otomatis saat kuota kategori penuh — lepas centang salah satu soal untuk menukar.
          </DialogDescription>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {QUESTION_CATEGORIES.map((cat) => {
              const count = pickedCounts[cat];
              const quota = SKD_QUOTAS[cat];
              const isFull = count >= quota;
              return (
                <Badge key={cat} variant={isFull ? "default" : "secondary"} className="tabular-nums">
                  {cat} {count}/{quota}
                </Badge>
              );
            })}
          </div>
        </DialogHeader>

        {/* Filter Controls */}
        <div className="flex flex-col gap-2 border-y py-3">
          <div className="flex flex-wrap gap-1">
            {(["ALL", ...QUESTION_CATEGORIES] as const).map((cat) => (
              <Button
                key={cat}
                type="button"
                size="xs"
                variant={category === cat ? "default" : "outline"}
                onClick={() => {
                  setCategory(cat);
                  setSubtopic("ALL");
                  setPage(1);
                }}
              >
                {cat === "ALL" ? "Semua" : cat}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari isi soal atau subtopik..."
                className="pl-8 text-xs"
              />
            </div>
            <Select
              items={subtopicItems}
              value={subtopic}
              onValueChange={(v) => {
                setSubtopic(v ?? "ALL");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {subtopicItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Paginated Results */}
        <div className="flex min-h-[260px] flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {isLoading && !result ? (
            <div className="flex flex-1 items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Spinner />
              Memuat soal...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
              Tidak ada soal yang sesuai filter saat ini.
            </div>
          ) : (
            <div className={`flex flex-col gap-2 ${isLoading ? "opacity-60" : ""}`}>
              {items.map((q) => {
                const checked = pickedIds.has(q.id);
                const categoryFull = pickedCounts[q.category] >= SKD_QUOTAS[q.category];
                const locked = !checked && categoryFull;

                return (
                  <label
                    key={q.id}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${
                      locked
                        ? "cursor-not-allowed opacity-55"
                        : "cursor-pointer hover:bg-muted/40"
                    } ${checked ? "border-primary/40 bg-primary/5" : ""}`}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={locked}
                      onCheckedChange={() => onTogglePick(q)}
                      className="mt-0.5"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">{q.category}</Badge>
                        <Badge variant="outline">{DIFFICULTY_LABELS[q.difficulty]}</Badge>
                        <span className="text-xs text-muted-foreground">{q.subtopic}</span>
                        {q.otherPackageCount > 0 && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-muted-foreground"
                          >
                            Dipakai {q.otherPackageCount} paket
                          </Badge>
                        )}
                      </div>
                      <p className="line-clamp-2 text-xs text-foreground">{q.stem}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="items-center justify-between gap-3 sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span>
              {total === 0
                ? "0 soal"
                : `Menampilkan ${rangeStart}–${rangeEnd} dari ${total.toLocaleString("id-ID")} soal`}
            </span>
            {isLoading && result && <Spinner className="size-3" />}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeftIcon data-icon="inline-start" />
              Sebelumnya
            </Button>
            <span className="text-xs tabular-nums text-muted-foreground">
              {currentPage}/{totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Berikutnya
              <ChevronRightIcon data-icon="inline-end" />
            </Button>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              Selesai
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
