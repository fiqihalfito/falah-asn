import { useEffect, useMemo, useRef, useState } from "react";
import { data, Link, useFetcher } from "react-router";
import { desc, eq, sql } from "drizzle-orm";
import type { Route } from "./+types/question-import";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { examPackages, packageQuestions } from "~/db/schema";
import { DIFFICULTY_LABELS } from "~/lib/cpns-rules";
import {
  annotateDuplicatesWithDb,
  commitReviewedQuestions,
  parseQuestionsImportContent,
} from "~/lib/question-import.server";
import {
  annotateBatchDuplicates,
  detectImportFormat,
  normalizeStemForDedupe,
  validateSingleQuestionInput,
  type ValidatedImportRow,
} from "~/lib/question-import-shared";
import { AiPromptBuilder } from "~/components/admin/ai-prompt-builder";
import { ImportReviewSheet } from "~/components/admin/import-review-sheet";
import { MathContent } from "~/components/math-content";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { toast } from "~/components/ui/toast";
import { cn } from "cn";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  CopyXIcon,
  ExternalLinkIcon,
  EyeIcon,
  FilterXIcon,
  HistoryIcon,
  RefreshCwIcon,
  SparklesIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";

const DRAFT_STORAGE_KEY = "falah-asn:admin-import-draft:v1";

type ImportFormatOption = "auto" | "json" | "csv";
type RowFilter = "all" | "valid" | "error" | "duplicate";
type InitialStatusOption = "active" | "draft";

type PersistedDraft = {
  format: ImportFormatOption;
  detectedFormat: "csv" | "json" | null;
  content: string;
  rows: ValidatedImportRow[];
  selectedRowNumbers: number[];
  targetPackageId: string;
  initialStatus: InitialStatusOption;
  savedAt: string;
};

type ParseActionResult = {
  kind: "parsed";
  requestedFormat: ImportFormatOption;
  detectedFormat: "csv" | "json";
  content: string;
  rows: ValidatedImportRow[];
  parseError?: string;
};

type RecheckActionResult = {
  kind: "rechecked";
  rows: ValidatedImportRow[];
};

type CommitActionResult = {
  kind: "imported";
  insertedCount: number;
  skippedCount: number;
  packageId: string | null;
  packageTitle: string | null;
};

type ErrorActionResult = {
  kind: "error";
  message: string;
};

export function meta(): Route.MetaDescriptors {
  return [{ title: "Impor & Review Soal AI — Admin Falah ASN" }];
}

export async function loader(_args: Route.LoaderArgs) {
  const packages = await db
    .select({
      id: examPackages.id,
      title: examPackages.title,
      slug: examPackages.slug,
      status: examPackages.status,
      questionCount: sql<number>`count(${packageQuestions.questionId})::int`,
    })
    .from(examPackages)
    .leftJoin(packageQuestions, eq(packageQuestions.packageId, examPackages.id))
    .groupBy(examPackages.id)
    .orderBy(desc(examPackages.createdAt));

  return { packages };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "parse");

  if (intent === "parse") {
    const rawFormat = String(formData.get("format") ?? "auto");
    const requestedFormat: ImportFormatOption =
      rawFormat === "json" || rawFormat === "csv" ? rawFormat : "auto";

    let content = String(formData.get("content") ?? "");
    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      content = await file.text();
    }

    const parsed = parseQuestionsImportContent(content, requestedFormat);
    const rows = parsed.parseError
      ? parsed.rows
      : await annotateDuplicatesWithDb(parsed.rows);

    return data<ParseActionResult>({
      kind: "parsed",
      requestedFormat,
      detectedFormat: parsed.detectedFormat,
      content,
      rows,
      parseError: parsed.parseError,
    });
  }

  if (intent === "recheck_duplicates") {
    const rowsJson = String(formData.get("rowsJson") ?? "[]");
    let rawRows: unknown;
    try {
      rawRows = JSON.parse(rowsJson);
    } catch {
      return data<ErrorActionResult>(
        { kind: "error", message: "Format data baris tidak valid saat cek ulang duplikat." },
        { status: 400 },
      );
    }

    if (!Array.isArray(rawRows)) {
      return data<ErrorActionResult>(
        { kind: "error", message: "Data baris harus berupa array." },
        { status: 400 },
      );
    }

    const revalidated = rawRows.map((item, idx) => {
      const candidate =
        typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
      const rowNum =
        typeof candidate.rowNumber === "number" && Number.isFinite(candidate.rowNumber)
          ? candidate.rowNumber
          : idx + 1;
      return validateSingleQuestionInput(item, rowNum);
    });

    const batchChecked = annotateBatchDuplicates(revalidated);
    const dbChecked = await annotateDuplicatesWithDb(batchChecked);

    return data<RecheckActionResult>({
      kind: "rechecked",
      rows: dbChecked,
    });
  }

  if (intent === "commit") {
    const rowsJson = String(formData.get("rowsJson") ?? "[]");
    const rawTargetPackageId = String(formData.get("targetPackageId") ?? "none").trim();
    const targetPackageId =
      rawTargetPackageId && rawTargetPackageId !== "none" ? rawTargetPackageId : null;
    const isActive = String(formData.get("isActive") ?? "true") === "true";

    let rawRows: unknown;
    try {
      rawRows = JSON.parse(rowsJson);
    } catch {
      return data<ErrorActionResult>(
        { kind: "error", message: "Format data soal yang dipilih tidak valid." },
        { status: 400 },
      );
    }

    if (!Array.isArray(rawRows) || rawRows.length === 0) {
      return data<ErrorActionResult>(
        { kind: "error", message: "Pilih minimal 1 soal valid untuk disimpan." },
        { status: 400 },
      );
    }

    try {
      const result = await commitReviewedQuestions({
        rows: rawRows,
        userId: user.id,
        isActive,
        targetPackageId,
      });

      return data<CommitActionResult>({
        kind: "imported",
        insertedCount: result.insertedCount,
        skippedCount: result.skippedCount,
        packageId: result.packageId,
        packageTitle: result.packageTitle,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan soal.";
      return data<ErrorActionResult>({ kind: "error", message }, { status: 400 });
    }
  }

  return data<ErrorActionResult>(
    { kind: "error", message: "Aksi impor tidak dikenali." },
    { status: 400 },
  );
}

function hasLatexSyntax(text: string): boolean {
  return /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/.test(text);
}

function hasAnySvg(row: ValidatedImportRow): boolean {
  if (row.stemSvg || row.explanationSvg) return true;
  return row.options.some((opt) => Boolean(opt.svg));
}

function isSameDuplicate(
  a: ValidatedImportRow["duplicate"],
  b: ValidatedImportRow["duplicate"],
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.source === b.source &&
    (a.existingQuestionId ?? null) === (b.existingQuestionId ?? null) &&
    (a.firstRowNumber ?? null) === (b.firstRowNumber ?? null)
  );
}

function formatPackageStatusLabel(status: string): string {
  if (status === "published") return "Publik";
  if (status === "archived") return "Arsip";
  return "Draft";
}

export default function QuestionImportPage({ loaderData }: Route.ComponentProps) {
  const { packages } = loaderData;

  const parseFetcher = useFetcher<ParseActionResult>();
  const recheckFetcher = useFetcher<RecheckActionResult | ErrorActionResult>();
  const commitFetcher = useFetcher<CommitActionResult | ErrorActionResult>();

  const [format, setFormat] = useState<ImportFormatOption>("auto");
  const [detectedFormat, setDetectedFormat] = useState<"csv" | "json" | null>(null);
  const [content, setContent] = useState("");
  const [rows, setRows] = useState<ValidatedImportRow[]>([]);
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<RowFilter>("all");
  const [targetPackageId, setTargetPackageId] = useState<string>("none");
  const [initialStatus, setInitialStatus] = useState<InitialStatusOption>("active");
  const [parseError, setParseError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<CommitActionResult | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [reviewRowNumber, setReviewRowNumber] = useState<number | null>(null);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [draftRestoredAt, setDraftRestoredAt] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastParseDataRef = useRef<ParseActionResult | undefined>(undefined);
  const lastRecheckDataRef = useRef<RecheckActionResult | ErrorActionResult | undefined>(undefined);
  const lastCommitDataRef = useRef<CommitActionResult | ErrorActionResult | undefined>(undefined);

  const packageItems = useMemo(() => {
    return [
      { label: "Hanya simpan ke Bank Soal", value: "none" },
      ...packages.map((pkg) => ({
        label: `${pkg.title} (${pkg.questionCount} soal · ${formatPackageStatusLabel(pkg.status)})`,
        value: pkg.id,
      })),
    ];
  }, [packages]);

  // Hydration-safe draft restore from localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedDraft>;
        const restoredRows = Array.isArray(parsed.rows) ? parsed.rows : [];
        const restoredContent = typeof parsed.content === "string" ? parsed.content : "";
        if (restoredRows.length > 0 || restoredContent.trim().length > 0) {
          if (parsed.format === "auto" || parsed.format === "json" || parsed.format === "csv") {
            setFormat(parsed.format);
          }
          if (parsed.detectedFormat === "json" || parsed.detectedFormat === "csv") {
            setDetectedFormat(parsed.detectedFormat);
          }
          setContent(restoredContent);
          setRows(restoredRows);
          if (Array.isArray(parsed.selectedRowNumbers)) {
            const validRowNumbers = new Set(
              restoredRows.filter((r) => r.isValid).map((r) => r.rowNumber),
            );
            setSelectedSet(
              new Set(parsed.selectedRowNumbers.filter((n) => validRowNumbers.has(n))),
            );
          }
          if (typeof parsed.targetPackageId === "string") {
            setTargetPackageId(parsed.targetPackageId);
          }
          if (parsed.initialStatus === "active" || parsed.initialStatus === "draft") {
            setInitialStatus(parsed.initialStatus);
          }
          setDraftRestoredAt(
            typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
          );
        }
      }
    } catch {
      // Ignore corrupt localStorage draft
    } finally {
      setHasHydrated(true);
    }
  }, []);

  // Auto-save draft whenever state changes after hydration
  useEffect(() => {
    if (!hasHydrated) return;
    try {
      if (rows.length === 0 && content.trim().length === 0) {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
        return;
      }
      const payload: PersistedDraft = {
        format,
        detectedFormat,
        content,
        rows,
        selectedRowNumbers: Array.from(selectedSet),
        targetPackageId,
        initialStatus,
        savedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    hasHydrated,
    format,
    detectedFormat,
    content,
    rows,
    selectedSet,
    targetPackageId,
    initialStatus,
  ]);

  // Handle parse result
  useEffect(() => {
    const result = parseFetcher.data;
    if (!result || result === lastParseDataRef.current) return;
    lastParseDataRef.current = result;

    setCommitResult(null);
    setCommitError(null);
    setDetectedFormat(result.detectedFormat);
    setContent(result.content);
    setParseError(result.parseError ?? null);
    setRows(result.rows);
    setFilter("all");
    setReviewRowNumber(null);

    if (result.parseError) {
      toast.add({
        title: "Gagal membaca data impor",
        description: result.parseError,
        type: "error",
      });
      return;
    }

    const defaultChecked = new Set(
      result.rows
        .filter((row) => row.isValid && !row.duplicate)
        .map((row) => row.rowNumber),
    );
    setSelectedSet(defaultChecked);
    setDraftRestoredAt(null);

    const dupCount = result.rows.filter((r) => Boolean(r.duplicate)).length;
    const errCount = result.rows.filter((r) => !r.isValid).length;
    toast.add({
      title: `Analisis selesai (${result.detectedFormat.toUpperCase()})`,
      description: `${result.rows.length} baris ditemukan · ${defaultChecked.size} terpilih otomatis${errCount > 0 ? ` · ${errCount} error` : ""}${dupCount > 0 ? ` · ${dupCount} duplikat` : ""}.`,
      type: errCount > 0 ? "warning" : "success",
    });
  }, [parseFetcher.data]);

  // Handle DB duplicate recheck result (without clobbering newer inline edits)
  useEffect(() => {
    const result = recheckFetcher.data;
    if (!result || result === lastRecheckDataRef.current) return;
    lastRecheckDataRef.current = result;

    if (result.kind !== "rechecked") return;

    const checkedByRowNumber = new Map(
      result.rows.map((r) => [r.rowNumber, r]),
    );

    setRows((prevRows) => {
      let changed = false;
      const nextRows = prevRows.map((current) => {
        const fresh = checkedByRowNumber.get(current.rowNumber);
        if (!fresh) return current;
        if (
          normalizeStemForDedupe(fresh.stem) !==
          normalizeStemForDedupe(current.stem)
        ) {
          return current;
        }
        const nextDuplicate = fresh.duplicate ?? null;
        if (isSameDuplicate(current.duplicate, nextDuplicate)) {
          return current;
        }
        changed = true;
        return {
          ...current,
          duplicate: nextDuplicate,
        };
      });
      return changed ? nextRows : prevRows;
    });
  }, [recheckFetcher.data]);

  // Handle commit result
  useEffect(() => {
    const result = commitFetcher.data;
    if (!result || result === lastCommitDataRef.current) return;
    lastCommitDataRef.current = result;

    if (result.kind === "error") {
      setCommitError(result.message);
      toast.add({
        title: "Gagal menyimpan soal",
        description: result.message,
        type: "error",
      });
      return;
    }

    setCommitError(null);
    setCommitResult(result);
    setRows([]);
    setSelectedSet(new Set());
    setContent("");
    setDetectedFormat(null);
    setParseError(null);
    setDraftRestoredAt(null);
    setReviewRowNumber(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }

    toast.add({
      title: "Soal berhasil disimpan",
      description: result.packageTitle
        ? `${result.insertedCount} soal ditambahkan ke Bank Soal & paket "${result.packageTitle}".`
        : `${result.insertedCount} soal ditambahkan ke Bank Soal.`,
      type: "success",
    });
  }, [commitFetcher.data]);

  const liveDetectedHint = useMemo(() => {
    if (format !== "auto" || !content.trim()) return null;
    return detectImportFormat(content);
  }, [format, content]);

  const counts = useMemo(() => {
    let valid = 0;
    let error = 0;
    let duplicate = 0;
    let selected = 0;
    for (const row of rows) {
      if (row.isValid) valid++;
      else error++;
      if (row.duplicate) duplicate++;
      if (row.isValid && selectedSet.has(row.rowNumber)) selected++;
    }
    return { total: rows.length, valid, error, duplicate, selected };
  }, [rows, selectedSet]);

  const filteredRows = useMemo(() => {
    switch (filter) {
      case "valid":
        return rows.filter((r) => r.isValid);
      case "error":
        return rows.filter((r) => !r.isValid);
      case "duplicate":
        return rows.filter((r) => Boolean(r.duplicate));
      default:
        return rows;
    }
  }, [rows, filter]);

  const selectedRowsPayload = useMemo(
    () => rows.filter((r) => r.isValid && selectedSet.has(r.rowNumber)),
    [rows, selectedSet],
  );

  const activeReviewIndex = useMemo(
    () =>
      reviewRowNumber === null
        ? -1
        : filteredRows.findIndex((r) => r.rowNumber === reviewRowNumber),
    [filteredRows, reviewRowNumber],
  );

  const activeReviewRow =
    activeReviewIndex >= 0
      ? filteredRows[activeReviewIndex]
      : rows.find((r) => r.rowNumber === reviewRowNumber) ?? null;

  const isParsing = parseFetcher.state !== "idle";
  const isRechecking = recheckFetcher.state !== "idle";
  const isCommitting = commitFetcher.state !== "idle";

  function handleToggleRow(rowNumber: number, checked: boolean) {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (checked) next.add(rowNumber);
      else next.delete(rowNumber);
      return next;
    });
  }

  function handleSelectAllValid() {
    setSelectedSet(
      new Set(
        rows
          .filter((r) => r.isValid && !r.duplicate)
          .map((r) => r.rowNumber),
      ),
    );
  }

  function handleClearSelection() {
    setSelectedSet(new Set());
  }

  function handleDiscardDraft() {
    setRows([]);
    setSelectedSet(new Set());
    setContent("");
    setDetectedFormat(null);
    setParseError(null);
    setCommitError(null);
    setDraftRestoredAt(null);
    setReviewRowNumber(null);
    setFilter("all");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    toast.add({
      title: "Draft dibuang",
      description: "Sesi review sementara telah dibersihkan.",
      type: "info",
    });
  }

  function handleRecheckDuplicates() {
    if (rows.length === 0) return;
    recheckFetcher.submit(
      {
        intent: "recheck_duplicates",
        rowsJson: JSON.stringify(rows),
      },
      { method: "post" },
    );
  }

  function handleSaveRow(updated: ValidatedImportRow) {
    const previous = rows.find((r) => r.rowNumber === updated.rowNumber);
    const replaced = rows.map((r) =>
      r.rowNumber === updated.rowNumber ? updated : r,
    );
    const batchAnnotated = annotateBatchDuplicates(replaced);
    const freshUpdated = batchAnnotated.find(
      (r) => r.rowNumber === updated.rowNumber,
    );

    setRows(batchAnnotated);

    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (!freshUpdated || !freshUpdated.isValid) {
        next.delete(updated.rowNumber);
      } else if (previous && !previous.isValid && freshUpdated.isValid && !freshUpdated.duplicate) {
        next.add(updated.rowNumber);
      }
      return next;
    });

    recheckFetcher.submit(
      {
        intent: "recheck_duplicates",
        rowsJson: JSON.stringify(batchAnnotated),
      },
      { method: "post" },
    );
  }

  function handleNavigateSheet(direction: "prev" | "next") {
    if (activeReviewIndex < 0) return;
    const nextIndex = direction === "prev" ? activeReviewIndex - 1 : activeReviewIndex + 1;
    const target = filteredRows[nextIndex];
    if (target) {
      setReviewRowNumber(target.rowNumber);
    }
  }

  function handleCommit() {
    if (selectedRowsPayload.length === 0) return;
    setCommitError(null);
    commitFetcher.submit(
      {
        intent: "commit",
        rowsJson: JSON.stringify(selectedRowsPayload),
        targetPackageId,
        isActive: initialStatus === "active" ? "true" : "false",
      },
      { method: "post" },
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link to="/admin/questions" />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          Kembali ke Bank Soal
        </Button>
        {draftRestoredAt && (
          <Badge variant="outline">
            <HistoryIcon data-icon="inline-start" />
            Draft lokal dipulihkan
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <SparklesIcon className="text-primary" />
            Impor &amp; Review Soal AI
          </h1>
          <p className="text-sm text-muted-foreground">
            Buat prompt siap pakai untuk AI, tempel atau unggah output JSON/CSV, review visual LaTeX &amp; SVG, deteksi duplikat, lalu simpan langsung ke Bank Soal atau Paket Tryout.
          </p>
        </div>
        {(rows.length > 0 || content.trim().length > 0) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDiscardDraft}
          >
            <Trash2Icon data-icon="inline-start" />
            Buang Draft
          </Button>
        )}
      </div>

      {commitResult && (
        <Alert className="border-success/50 bg-success/10">
          <CheckCircle2Icon className="text-success" />
          <AlertTitle>Berhasil Menyimpan Soal!</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <strong>{commitResult.insertedCount}</strong> soal valid telah disimpan ke Bank Soal
              {commitResult.packageTitle && (
                <>
                  {" "}dan ditambahkan ke paket{" "}
                  <strong>{commitResult.packageTitle}</strong>
                </>
              )}
              {commitResult.skippedCount > 0 &&
                ` (${commitResult.skippedCount} baris dilewati)`}
              .
            </span>
            <div className="flex flex-wrap gap-2">
              {commitResult.packageId && (
                <Button
                  size="sm"
                  variant="outline"
                  render={<Link to={`/admin/packages/${commitResult.packageId}/edit`} />}
                  nativeButton={false}
                >
                  <ExternalLinkIcon data-icon="inline-start" />
                  Buka Paket Tryout
                </Button>
              )}
              <Button
                size="sm"
                render={<Link to="/admin/questions" />}
                nativeButton={false}
              >
                Lihat Bank Soal
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {commitError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Menyimpan</AlertTitle>
          <AlertDescription>{commitError}</AlertDescription>
        </Alert>
      )}

      {parseError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Membaca Output Impor</AlertTitle>
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <AiPromptBuilder />

        <Card>
          <parseFetcher.Form
            method="post"
            encType="multipart/form-data"
            className="flex flex-1 flex-col"
          >
            <input type="hidden" name="intent" value="parse" />
            <input type="hidden" name="format" value={format} />
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UploadIcon className="text-primary" />
                Unggah / Tempel Output AI
              </CardTitle>
              <CardDescription>
                Mendukung blok markdown <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">```json</code> / <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">```csv</code> dengan teks pengantar dari AI.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1 pt-4">
              <FieldGroup>
                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel>Format Input</FieldLabel>
                    {liveDetectedHint && (
                      <Badge variant="secondary">
                        Terdeteksi: {liveDetectedHint.toUpperCase()}
                      </Badge>
                    )}
                  </div>
                  <ToggleGroup
                    variant="outline"
                    size="sm"
                    spacing={1}
                    value={[format]}
                    onValueChange={(values) => {
                      const next = values[0] as ImportFormatOption | undefined;
                      if (next) setFormat(next);
                    }}
                  >
                    <ToggleGroupItem value="auto">Auto</ToggleGroupItem>
                    <ToggleGroupItem value="json">JSON</ToggleGroupItem>
                    <ToggleGroupItem value="csv">CSV</ToggleGroupItem>
                  </ToggleGroup>
                </Field>

                <Field>
                  <FieldLabel htmlFor="import-file">Unggah File (.json / .csv)</FieldLabel>
                  <Input
                    ref={fileInputRef}
                    id="import-file"
                    type="file"
                    name="file"
                    accept=".json,.csv,application/json,text/csv"
                  />
                  <FieldDescription>
                    Jika file dipilih, isi file diprioritaskan daripada teks di bawah.
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel htmlFor="import-content">Atau Tempel Output AI</FieldLabel>
                  <Textarea
                    id="import-content"
                    name="content"
                    rows={12}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={
                      format === "csv"
                        ? "category,subtopic,difficulty,stem,stem_svg,option_a,score_a,..."
                        : '[{"category": "TIU", "subtopic": "Numerik - Berhitung", "stem": "...", ...}]'
                    }
                    className="font-mono text-xs leading-relaxed"
                  />
                </Field>
              </FieldGroup>
            </CardContent>
            <CardFooter className="mt-4 justify-end gap-2">
              <Button type="submit" disabled={isParsing}>
                {isParsing ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <EyeIcon data-icon="inline-start" />
                )}
                {isParsing ? "Menganalisis..." : "Analisis & Review"}
              </Button>
            </CardFooter>
          </parseFetcher.Form>
        </Card>
      </div>

      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Total Baris</CardDescription>
                <CardTitle className="text-2xl tabular-nums">{counts.total}</CardTitle>
              </CardHeader>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Valid</CardDescription>
                <CardTitle className="text-2xl text-success tabular-nums">
                  {counts.valid}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Error</CardDescription>
                <CardTitle className="text-2xl text-destructive tabular-nums">
                  {counts.error}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Duplikat</CardDescription>
                <CardTitle className="text-2xl text-warning-ink tabular-nums">
                  {counts.duplicate}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Terpilih</CardDescription>
                <CardTitle className="text-2xl text-primary tabular-nums">
                  {counts.selected}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardCheckIcon className="text-primary" />
                Daftar Review Soal
                {detectedFormat && (
                  <Badge variant="outline">{detectedFormat.toUpperCase()}</Badge>
                )}
              </CardTitle>
              <CardDescription>
                Klik baris mana saja untuk membuka pratinjau visual LaTeX/SVG dan edit cepat. Baris duplikat tidak dicentang otomatis, namun dapat dicentang manual bila memang soal baru.
              </CardDescription>
              <CardAction className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRechecking}
                  onClick={handleRecheckDuplicates}
                >
                  {isRechecking ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <RefreshCwIcon data-icon="inline-start" />
                  )}
                  Cek Duplikat
                </Button>
              </CardAction>
            </CardHeader>

            <CardContent className="flex flex-col gap-4 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ToggleGroup
                  variant="outline"
                  size="sm"
                  spacing={1}
                  className="flex-wrap"
                  value={[filter]}
                  onValueChange={(values) => {
                    const next = values[0] as RowFilter | undefined;
                    if (next) setFilter(next);
                  }}
                >
                  <ToggleGroupItem value="all">Semua ({counts.total})</ToggleGroupItem>
                  <ToggleGroupItem value="valid">Valid ({counts.valid})</ToggleGroupItem>
                  <ToggleGroupItem value="error">Error ({counts.error})</ToggleGroupItem>
                  <ToggleGroupItem value="duplicate">
                    Duplikat ({counts.duplicate})
                  </ToggleGroupItem>
                </ToggleGroup>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSelectAllValid}
                  >
                    Pilih Semua Valid
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearSelection}
                  >
                    Kosongkan Pilihan
                  </Button>
                </div>
              </div>

              {filteredRows.length === 0 ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <FilterXIcon />
                    </EmptyMedia>
                    <EmptyTitle>Tidak ada soal pada filter ini</EmptyTitle>
                    <EmptyDescription>
                      Ubah filter di atas untuk melihat seluruh baris hasil analisis.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">Pilih</TableHead>
                        <TableHead className="w-14">#</TableHead>
                        <TableHead className="w-48">Kategori &amp; Subtopik</TableHead>
                        <TableHead className="w-28">Kesulitan</TableHead>
                        <TableHead>Pertanyaan</TableHead>
                        <TableHead className="w-44">Status</TableHead>
                        <TableHead className="w-28 text-right">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRows.map((row) => {
                        const isChecked = row.isValid && selectedSet.has(row.rowNumber);
                        const latexPresent = hasLatexSyntax(row.stem) || hasLatexSyntax(row.explanation);
                        const svgPresent = hasAnySvg(row);

                        return (
                          <TableRow
                            key={row.rowNumber}
                            onClick={() => setReviewRowNumber(row.rowNumber)}
                            className="cursor-pointer"
                          >
                            <TableCell
                              onClick={(e) => e.stopPropagation()}
                              className="align-middle"
                            >
                              <Checkbox
                                checked={isChecked}
                                disabled={!row.isValid}
                                aria-label={`Pilih soal baris ${row.rowNumber}`}
                                onCheckedChange={(checked) =>
                                  handleToggleRow(row.rowNumber, Boolean(checked))
                                }
                              />
                            </TableCell>
                            <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                              #{row.rowNumber}
                            </TableCell>
                            <TableCell className="whitespace-normal">
                              <div className="flex flex-col gap-1">
                                <Badge variant="secondary">{row.category}</Badge>
                                <span className="line-clamp-1 text-xs text-muted-foreground">
                                  {row.subtopic || "Tanpa subtopik"}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge variant="outline">
                                {DIFFICULTY_LABELS[row.difficulty] ?? row.difficulty}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-md whitespace-normal">
                              <div className="flex flex-col gap-1.5">
                                <div className="line-clamp-2 text-sm">
                                  {row.stem ? (
                                    <MathContent inline content={row.stem} />
                                  ) : (
                                    <span className="italic text-muted-foreground">
                                      (Pertanyaan kosong)
                                    </span>
                                  )}
                                </div>
                                {(latexPresent || svgPresent || row.stemImageUrl) && (
                                  <div className="flex flex-wrap gap-1">
                                    {latexPresent && (
                                      <Badge variant="outline">LaTeX</Badge>
                                    )}
                                    {svgPresent && (
                                      <Badge variant="outline">SVG</Badge>
                                    )}
                                    {row.stemImageUrl && (
                                      <Badge variant="outline">Gambar</Badge>
                                    )}
                                  </div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-normal">
                              <div className="flex flex-col gap-1">
                                {row.isValid ? (
                                  <Badge className="bg-success text-success-foreground">
                                    Valid
                                  </Badge>
                                ) : (
                                  <Badge variant="destructive">
                                    {row.errors.length} Error
                                  </Badge>
                                )}
                                {row.duplicate && (
                                  <Badge
                                    variant="outline"
                                    className="border-warning bg-warning/20 text-warning-ink"
                                  >
                                    <CopyXIcon data-icon="inline-start" />
                                    {row.duplicate.source === "database"
                                      ? "Duplikat DB"
                                      : `Duplikat #${row.duplicate.firstRowNumber}`}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell
                              className="text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button
                                type="button"
                                variant={row.isValid ? "outline" : "destructive"}
                                size="sm"
                                onClick={() => setReviewRowNumber(row.rowNumber)}
                              >
                                {row.isValid ? "Review" : "Perbaiki"}
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              <Separator />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Field>
                  <FieldLabel>Langsung masukkan ke Paket Tryout (Opsional)</FieldLabel>
                  <Select
                    items={packageItems}
                    value={targetPackageId}
                    onValueChange={(value) => {
                      if (value !== null) setTargetPackageId(value);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Pilih paket tryout" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {packageItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Soal terpilih akan otomatis diurutkan di bagian akhir paket tryout yang dipilih.
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel>Status Awal Soal</FieldLabel>
                  <ToggleGroup
                    variant="outline"
                    size="sm"
                    spacing={1}
                    value={[initialStatus]}
                    onValueChange={(values) => {
                      const next = values[0] as InitialStatusOption | undefined;
                      if (next) setInitialStatus(next);
                    }}
                  >
                    <ToggleGroupItem value="active">Aktif langsung</ToggleGroupItem>
                    <ToggleGroupItem value="draft">Draft (Nonaktif)</ToggleGroupItem>
                  </ToggleGroup>
                  <FieldDescription>
                    Soal berstatus Draft tersimpan di Bank Soal namun belum muncul di paket acak latihan.
                  </FieldDescription>
                </Field>
              </div>
            </CardContent>

            <CardFooter className="flex-wrap justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                <strong className={cn("tabular-nums text-foreground")}>
                  {counts.selected}
                </strong>{" "}
                dari <span className="tabular-nums">{counts.total}</span> soal dipilih untuk disimpan.
              </p>
              <Button
                type="button"
                disabled={counts.selected === 0 || isCommitting}
                onClick={handleCommit}
              >
                {isCommitting ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <UploadIcon data-icon="inline-start" />
                )}
                {isCommitting
                  ? "Menyimpan..."
                  : `Simpan ${counts.selected} Soal Terpilih`}
              </Button>
            </CardFooter>
          </Card>
        </>
      )}

      <ImportReviewSheet
        row={activeReviewRow}
        open={reviewRowNumber !== null && activeReviewRow !== null}
        onOpenChange={(open) => {
          if (!open) setReviewRowNumber(null);
        }}
        rowIndex={activeReviewIndex >= 0 ? activeReviewIndex : 0}
        totalRows={filteredRows.length}
        selected={
          activeReviewRow
            ? activeReviewRow.isValid && selectedSet.has(activeReviewRow.rowNumber)
            : false
        }
        onToggleSelected={handleToggleRow}
        onNavigate={handleNavigateSheet}
        onSaveRow={handleSaveRow}
      />
    </div>
  );
}
