import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyXIcon,
  EyeIcon,
  PencilIcon,
  RotateCcwIcon,
  SaveIcon,
} from "lucide-react";
import type { QuestionOption } from "~/db/schema";
import {
  CPNS_SUBTOPICS,
  DIFFICULTY_LABELS,
  OPTION_KEYS,
  type QuestionCategory,
  type QuestionDifficulty,
} from "~/lib/cpns-rules";
import {
  normalizeStemForDedupe,
  validateSingleQuestionInput,
  type ValidatedImportRow,
} from "~/lib/question-import-shared";
import { MathContent } from "~/components/math-content";
import { SafeSvg } from "~/components/safe-svg";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";

const CATEGORY_ITEMS: Array<{ label: string; value: QuestionCategory }> = [
  { label: "TWK", value: "TWK" },
  { label: "TIU", value: "TIU" },
  { label: "TKP", value: "TKP" },
];

const DIFFICULTY_ITEMS: Array<{ label: string; value: QuestionDifficulty }> = [
  { label: DIFFICULTY_LABELS.mudah, value: "mudah" },
  { label: DIFFICULTY_LABELS.sedang, value: "sedang" },
  { label: DIFFICULTY_LABELS.sulit, value: "sulit" },
];

const SCORE_ITEMS = [
  { label: "0", value: "0" },
  { label: "1", value: "1" },
  { label: "2", value: "2" },
  { label: "3", value: "3" },
  { label: "4", value: "4" },
  { label: "5", value: "5" },
];

type RawDraft = {
  category: QuestionCategory;
  subtopic: string;
  difficulty: QuestionDifficulty;
  stem: string;
  stemSvg: string;
  stemImageUrl: string;
  options: QuestionOption[];
  explanation: string;
  explanationSvg: string;
};

function rowToRawDraft(row: ValidatedImportRow): RawDraft {
  const optionsByKey = new Map(row.options.map((o) => [o.key, o]));
  const normalizedOptions: QuestionOption[] = OPTION_KEYS.map((key) => {
    const existing = optionsByKey.get(key);
    return {
      key,
      text: existing?.text ?? "",
      svg: existing?.svg ?? "",
      imageUrl: existing?.imageUrl ?? null,
      score: typeof existing?.score === "number" ? existing.score : 0,
    };
  });

  return {
    category: row.category,
    subtopic: row.subtopic,
    difficulty: row.difficulty,
    stem: row.stem,
    stemSvg: row.stemSvg ?? "",
    stemImageUrl: row.stemImageUrl ?? "",
    options: normalizedOptions,
    explanation: row.explanation,
    explanationSvg: row.explanationSvg ?? "",
  };
}

function buildValidationPayload(raw: RawDraft) {
  return {
    category: raw.category,
    subtopic: raw.subtopic,
    difficulty: raw.difficulty,
    stem: raw.stem,
    stemSvg: raw.stemSvg.trim() ? raw.stemSvg : null,
    stemImageUrl: raw.stemImageUrl.trim() ? raw.stemImageUrl.trim() : null,
    options: raw.options.map((opt) => ({
      key: opt.key,
      text: opt.text,
      svg: opt.svg && opt.svg.trim() ? opt.svg : null,
      imageUrl: opt.imageUrl ?? null,
      score: Number(opt.score),
    })),
    explanation: raw.explanation,
    explanationSvg: raw.explanationSvg.trim() ? raw.explanationSvg : null,
  };
}

export type ImportReviewSheetProps = {
  row: ValidatedImportRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rowIndex: number;
  totalRows: number;
  selected: boolean;
  onToggleSelected: (rowNumber: number, checked: boolean) => void;
  onNavigate: (direction: "prev" | "next") => void;
  onSaveRow: (updated: ValidatedImportRow) => void;
};

export function ImportReviewSheet({
  row,
  open,
  onOpenChange,
  rowIndex,
  totalRows,
  selected,
  onToggleSelected,
  onNavigate,
  onSaveRow,
}: ImportReviewSheetProps) {
  const [activeTab, setActiveTab] = useState<"preview" | "edit">("preview");
  const [rawDraft, setRawDraft] = useState<RawDraft | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const rowRef = useRef(row);
  rowRef.current = row;
  const currentRowNumber = row?.rowNumber ?? null;

  useEffect(() => {
    const targetRow = rowRef.current;
    if (!open || !targetRow) return;
    setRawDraft(rowToRawDraft(targetRow));
    setActiveTab(targetRow.isValid ? "preview" : "edit");
    setIsDirty(false);
  }, [open, currentRowNumber]);

  const validatedDraft = useMemo(() => {
    if (!row || !rawDraft) return row;
    const validated = validateSingleQuestionInput(
      buildValidationPayload(rawDraft),
      row.rowNumber,
    );
    const stemChanged =
      normalizeStemForDedupe(rawDraft.stem) !== normalizeStemForDedupe(row.stem);
    return {
      ...validated,
      duplicate: stemChanged ? null : row.duplicate ?? null,
    };
  }, [row, rawDraft]);

  function updateField<K extends keyof RawDraft>(field: K, value: RawDraft[K]) {
    setRawDraft((prev) => (prev ? { ...prev, [field]: value } : prev));
    setIsDirty(true);
  }

  function updateOption(
    index: number,
    patch: Partial<Pick<QuestionOption, "text" | "score" | "svg">>,
  ) {
    setRawDraft((prev) => {
      if (!prev) return prev;
      const nextOptions = prev.options.map((opt, idx) =>
        idx === index ? { ...opt, ...patch } : opt,
      );
      return { ...prev, options: nextOptions };
    });
    setIsDirty(true);
  }

  function handleReset() {
    if (!row) return;
    setRawDraft(rowToRawDraft(row));
    setIsDirty(false);
  }

  function handleSave() {
    if (!validatedDraft) return;
    onSaveRow(validatedDraft);
    setIsDirty(false);
    toast.add({
      title: `Baris #${validatedDraft.rowNumber} diperbarui`,
      description: validatedDraft.isValid
        ? "Validasi lolos dan siap disimpan ke Bank Soal."
        : `Masih ada ${validatedDraft.errors.length} error yang perlu diperbaiki.`,
      type: validatedDraft.isValid ? "success" : "warning",
    });
  }

  const subtopicSuggestionsId = row ? `subtopic-list-${row.rowNumber}` : "subtopic-list";
  const hasPrev = rowIndex > 0;
  const hasNext = rowIndex >= 0 && rowIndex < totalRows - 1;
  const hasStemError =
    validatedDraft?.errors.some((e) => e.toLowerCase().includes("stem") || e.toLowerCase().includes("pertanyaan")) ??
    false;
  const hasExplanationError =
    validatedDraft?.errors.some((e) => e.toLowerCase().includes("pembahasan") || e.toLowerCase().includes("explanation")) ??
    false;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="border-b pb-4">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <SheetTitle>
              {row ? `Review Soal #${row.rowNumber}` : "Review Soal"}
            </SheetTitle>
            {validatedDraft && (
              <Badge
                variant={validatedDraft.isValid ? "default" : "destructive"}
                className={cn(
                  validatedDraft.isValid && "bg-success text-success-foreground",
                )}
              >
                {validatedDraft.isValid ? "Valid" : "Error"}
              </Badge>
            )}
            {validatedDraft?.duplicate && (
              <Badge
                variant="outline"
                className="border-warning bg-warning/20 text-warning-ink"
              >
                {validatedDraft.duplicate.source === "database"
                  ? "Duplikat DB"
                  : `Duplikat #${validatedDraft.duplicate.firstRowNumber}`}
              </Badge>
            )}
            {isDirty && (
              <Badge variant="secondary">Belum diterapkan</Badge>
            )}
          </div>
          <SheetDescription>
            Periksa tampilan LaTeX, SVG figural, bobot nilai opsi, atau perbaiki langsung sebelum menyimpan ke Bank Soal.
          </SheetDescription>
        </SheetHeader>

        {row && rawDraft && validatedDraft && (
          <div className="flex flex-1 flex-col gap-4 px-4 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="sheet-select-row"
                  checked={selected}
                  disabled={!row.isValid}
                  onCheckedChange={(checked) =>
                    onToggleSelected(row.rowNumber, Boolean(checked))
                  }
                />
                <label
                  htmlFor="sheet-select-row"
                  className={cn(
                    "text-sm font-medium select-none",
                    !row.isValid && "text-muted-foreground",
                  )}
                >
                  Sertakan saat simpan
                </label>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="mr-1 text-xs text-muted-foreground tabular-nums">
                  {rowIndex + 1} / {totalRows}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={!hasPrev}
                  onClick={() => onNavigate("prev")}
                  aria-label="Soal sebelumnya"
                >
                  <ChevronLeftIcon />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={!hasNext}
                  onClick={() => onNavigate("next")}
                  aria-label="Soal berikutnya"
                >
                  <ChevronRightIcon />
                </Button>
              </div>
            </div>

            <Tabs
              value={activeTab}
              onValueChange={(value) => {
                if (value === "preview" || value === "edit") {
                  setActiveTab(value);
                }
              }}
              className="flex flex-1 flex-col gap-4"
            >
              <TabsList className="w-full sm:w-fit">
                <TabsTrigger value="preview">
                  <EyeIcon data-icon="inline-start" />
                  Pratinjau Visual
                </TabsTrigger>
                <TabsTrigger value="edit">
                  <PencilIcon data-icon="inline-start" />
                  Edit Cepat
                </TabsTrigger>
              </TabsList>

              <TabsContent value="preview" className="flex flex-col gap-4">
                {validatedDraft.errors.length > 0 && (
                  <Alert variant="destructive">
                    <AlertCircleIcon />
                    <AlertTitle>Validasi Gagal ({validatedDraft.errors.length})</AlertTitle>
                    <AlertDescription>
                      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                        {validatedDraft.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                )}

                {validatedDraft.duplicate && (
                  <Alert className="border-warning/60 bg-warning/10">
                    <CopyXIcon className="text-warning-ink" />
                    <AlertTitle className="text-warning-ink">
                      {validatedDraft.duplicate.source === "database"
                        ? "Terdeteksi Duplikat di Database"
                        : "Terdeteksi Duplikat dalam Batch Ini"}
                    </AlertTitle>
                    <AlertDescription>
                      {validatedDraft.duplicate.source === "database"
                        ? `Pertanyaan serupa sudah ada di Bank Soal (ID: ${validatedDraft.duplicate.existingQuestionId ?? "-"}). Anda tetap dapat mencentang baris ini bila ingin menyimpannya sebagai soal baru.`
                        : `Pertanyaan serupa sudah muncul pada baris #${validatedDraft.duplicate.firstRowNumber ?? "-"} di daftar impor ini.`}
                    </AlertDescription>
                  </Alert>
                )}

                {validatedDraft.warnings.length > 0 && (
                  <Alert className="border-warning/60 bg-warning/10">
                    <AlertTriangleIcon className="text-warning-ink" />
                    <AlertTitle className="text-warning-ink">Peringatan</AlertTitle>
                    <AlertDescription>
                      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                        {validatedDraft.warnings.map((warn, i) => (
                          <li key={i}>{warn}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{validatedDraft.category}</Badge>
                    <Badge variant="outline">{validatedDraft.subtopic || "Tanpa subtopik"}</Badge>
                    <Badge variant="outline">
                      {DIFFICULTY_LABELS[validatedDraft.difficulty]}
                    </Badge>
                  </div>
                  <Separator />
                  {validatedDraft.stem ? (
                    <MathContent content={validatedDraft.stem} className="text-sm" />
                  ) : (
                    <p className="text-sm italic text-muted-foreground">
                      Pertanyaan masih kosong.
                    </p>
                  )}

                  {validatedDraft.stemSvg && (
                    <div className="rounded-lg border bg-background p-4">
                      <SafeSvg
                        svg={validatedDraft.stemSvg}
                        label="Ilustrasi figural pertanyaan"
                        className="mx-auto max-w-md"
                      />
                    </div>
                  )}

                  {validatedDraft.stemImageUrl && (
                    <div className="flex justify-center rounded-lg border bg-background p-3">
                      <img
                        src={validatedDraft.stemImageUrl}
                        alt="Gambar pertanyaan"
                        className="max-h-72 w-auto rounded-md object-contain"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">Opsi Jawaban</h3>
                  <div className="flex flex-col gap-2">
                    {validatedDraft.options.map((opt) => {
                      const isBest = opt.score === 5;
                      return (
                        <div
                          key={opt.key}
                          className={cn(
                            "flex items-start justify-between gap-3 rounded-lg border p-3",
                            isBest
                              ? "border-success/50 bg-success/10"
                              : "bg-card",
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span
                              className={cn(
                                "flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold",
                                isBest
                                  ? "bg-success text-success-foreground"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              {opt.key}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
                              {opt.text ? (
                                <MathContent inline content={opt.text} className="text-sm" />
                              ) : (
                                <span className="text-sm italic text-muted-foreground">
                                  (Teks opsi kosong)
                                </span>
                              )}
                              {opt.svg && (
                                <div className="rounded-md border bg-background p-2">
                                  <SafeSvg
                                    svg={opt.svg}
                                    label={`Ilustrasi opsi ${opt.key}`}
                                    className="max-w-44"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                          <Badge
                            variant={isBest ? "default" : "outline"}
                            className={cn(
                              "shrink-0 tabular-nums",
                              isBest && "bg-success text-success-foreground",
                            )}
                          >
                            {opt.score > 0 ? `+${opt.score}` : opt.score}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-4">
                  <h3 className="text-sm font-medium">Pembahasan</h3>
                  {validatedDraft.explanation ? (
                    <MathContent content={validatedDraft.explanation} className="text-sm" />
                  ) : (
                    <p className="text-sm italic text-muted-foreground">
                      Pembahasan masih kosong.
                    </p>
                  )}
                  {validatedDraft.explanationSvg && (
                    <div className="mt-2 rounded-lg border bg-background p-3">
                      <SafeSvg
                        svg={validatedDraft.explanationSvg}
                        label="Ilustrasi pembahasan"
                        className="mx-auto max-w-md"
                      />
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="edit" className="flex flex-col gap-4">
                {validatedDraft.isValid ? (
                  <Alert className="border-success/50 bg-success/10">
                    <CheckCircle2Icon className="text-success" />
                    <AlertTitle>Struktur Valid</AlertTitle>
                    <AlertDescription>
                      Semua aturan skoring, teks wajib, URL gambar, dan sanitasi SVG lolos.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Alert variant="destructive">
                    <AlertCircleIcon />
                    <AlertTitle>
                      Masih Ada {validatedDraft.errors.length} Error Validasi
                    </AlertTitle>
                    <AlertDescription>
                      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                        {validatedDraft.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                )}

                <FieldGroup>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>Kategori</FieldLabel>
                      <Select
                        items={CATEGORY_ITEMS}
                        value={rawDraft.category}
                        onValueChange={(value) => {
                          if (value !== null) {
                            updateField("category", value as QuestionCategory);
                          }
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Pilih kategori" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {CATEGORY_ITEMS.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>

                    <Field>
                      <FieldLabel>Kesulitan</FieldLabel>
                      <Select
                        items={DIFFICULTY_ITEMS}
                        value={rawDraft.difficulty}
                        onValueChange={(value) => {
                          if (value !== null) {
                            updateField("difficulty", value as QuestionDifficulty);
                          }
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Pilih kesulitan" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {DIFFICULTY_ITEMS.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>

                  <Field>
                    <FieldLabel htmlFor="edit-subtopic">Subtopik</FieldLabel>
                    <Input
                      id="edit-subtopic"
                      list={subtopicSuggestionsId}
                      value={rawDraft.subtopic}
                      onChange={(e) => updateField("subtopic", e.target.value)}
                      placeholder="Contoh: Numerik - Berhitung"
                    />
                    <datalist id={subtopicSuggestionsId}>
                      {CPNS_SUBTOPICS[rawDraft.category].map((topic) => (
                        <option key={topic} value={topic} />
                      ))}
                    </datalist>
                  </Field>

                  <Field data-invalid={hasStemError || undefined}>
                    <FieldLabel htmlFor="edit-stem">Pertanyaan (Stem)</FieldLabel>
                    <Textarea
                      id="edit-stem"
                      rows={4}
                      value={rawDraft.stem}
                      aria-invalid={hasStemError || undefined}
                      onChange={(e) => updateField("stem", e.target.value)}
                      placeholder="Tulis pertanyaan (mendukung $LaTeX$ dan $$block$$)"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="edit-stem-svg">
                      SVG Figural Pertanyaan (Opsional)
                    </FieldLabel>
                    <Textarea
                      id="edit-stem-svg"
                      rows={3}
                      value={rawDraft.stemSvg}
                      onChange={(e) => updateField("stemSvg", e.target.value)}
                      placeholder='<svg viewBox="0 0 120 60" ...>...</svg>'
                      className="font-mono text-xs"
                    />
                    {rawDraft.stemSvg.trim() && (
                      <div className="rounded-lg border bg-background p-2">
                        <SafeSvg
                          svg={rawDraft.stemSvg}
                          label="Pratinjau SVG pertanyaan"
                          className="mx-auto max-w-xs"
                        />
                      </div>
                    )}
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="edit-stem-image">
                      URL Gambar Pertanyaan (Opsional)
                    </FieldLabel>
                    <Input
                      id="edit-stem-image"
                      value={rawDraft.stemImageUrl}
                      onChange={(e) => updateField("stemImageUrl", e.target.value)}
                      placeholder="https://... atau /images/..."
                    />
                    <FieldDescription>
                      Wajib diawali https:// atau path relatif /
                    </FieldDescription>
                  </Field>

                  <Separator />

                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-medium">Opsi Jawaban (A–E)</h3>
                      <span className="text-xs text-muted-foreground">
                        {rawDraft.category === "TKP"
                          ? "TKP: bobot unik 1, 2, 3, 4, 5"
                          : `${rawDraft.category}: satu skor 5 & empat skor 0`}
                      </span>
                    </div>

                    {rawDraft.options.map((opt, idx) => (
                      <div
                        key={opt.key}
                        className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3"
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-1.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-xs font-semibold text-secondary-foreground">
                            {opt.key}
                          </span>
                          <div className="min-w-0 flex-1">
                            <Input
                              aria-label={`Teks opsi ${opt.key}`}
                              value={opt.text}
                              onChange={(e) =>
                                updateOption(idx, { text: e.target.value })
                              }
                              placeholder={`Teks jawaban opsi ${opt.key}`}
                            />
                          </div>
                          <div className="w-20 shrink-0">
                            <Select
                              items={SCORE_ITEMS}
                              value={String(opt.score)}
                              onValueChange={(value) => {
                                if (value !== null) {
                                  updateOption(idx, { score: Number(value) });
                                }
                              }}
                            >
                              <SelectTrigger
                                aria-label={`Skor opsi ${opt.key}`}
                                className="w-full tabular-nums"
                              >
                                <SelectValue placeholder="Skor" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  {SCORE_ITEMS.map((item) => (
                                    <SelectItem key={item.value} value={item.value}>
                                      {item.label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <Textarea
                          rows={2}
                          aria-label={`SVG opsi ${opt.key}`}
                          value={opt.svg ?? ""}
                          onChange={(e) =>
                            updateOption(idx, { svg: e.target.value })
                          }
                          placeholder={`SVG opsional untuk opsi ${opt.key} (kosongkan jika teks biasa)`}
                          className="font-mono text-xs"
                        />
                        {opt.svg && opt.svg.trim() && (
                          <div className="rounded-md border bg-background p-2">
                            <SafeSvg
                              svg={opt.svg}
                              label={`Pratinjau SVG opsi ${opt.key}`}
                              className="max-w-36"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <Separator />

                  <Field data-invalid={hasExplanationError || undefined}>
                    <FieldLabel htmlFor="edit-explanation">Pembahasan</FieldLabel>
                    <Textarea
                      id="edit-explanation"
                      rows={4}
                      value={rawDraft.explanation}
                      aria-invalid={hasExplanationError || undefined}
                      onChange={(e) => updateField("explanation", e.target.value)}
                      placeholder="Jelaskan langkah penyelesaian soal"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="edit-explanation-svg">
                      SVG Pembahasan (Opsional)
                    </FieldLabel>
                    <Textarea
                      id="edit-explanation-svg"
                      rows={3}
                      value={rawDraft.explanationSvg}
                      onChange={(e) => updateField("explanationSvg", e.target.value)}
                      placeholder='<svg viewBox="0 0 120 60" ...>...</svg>'
                      className="font-mono text-xs"
                    />
                    {rawDraft.explanationSvg.trim() && (
                      <div className="rounded-lg border bg-background p-2">
                        <SafeSvg
                          svg={rawDraft.explanationSvg}
                          label="Pratinjau SVG pembahasan"
                          className="mx-auto max-w-xs"
                        />
                      </div>
                    )}
                  </Field>
                </FieldGroup>
              </TabsContent>
            </Tabs>
          </div>
        )}

        <SheetFooter className="flex-row items-center justify-end gap-2 border-t bg-popover">
          {isDirty && (
            <Button type="button" variant="outline" onClick={handleReset}>
              <RotateCcwIcon data-icon="inline-start" />
              Reset
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Tutup
          </Button>
          {activeTab === "edit" && validatedDraft && (
            <Button type="button" onClick={handleSave}>
              <SaveIcon data-icon="inline-start" />
              Terapkan Perubahan
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
