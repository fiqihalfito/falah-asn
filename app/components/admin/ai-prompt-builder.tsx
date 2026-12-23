import { useMemo, useState } from "react";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  SparklesIcon,
} from "lucide-react";
import {
  CPNS_DEFAULTS,
  CPNS_SUBTOPICS,
  DIFFICULTY_LABELS,
  type QuestionCategory,
  type QuestionDifficulty,
} from "~/lib/cpns-rules";
import {
  buildAiPromptTemplate,
  type AiPromptOptions,
} from "~/lib/question-import-shared";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { toast } from "~/components/ui/toast";

type CategoryChoice = QuestionCategory | "MIXED";
type DifficultyChoice = QuestionDifficulty | "campuran";

const OFFICIAL_MAX_COUNT: Record<CategoryChoice, { count: number; label: string }> = {
  TWK: {
    count: CPNS_DEFAULTS.twkCount,
    label: `${CPNS_DEFAULTS.twkCount} soal (Maksimal Resmi TWK)`,
  },
  TIU: {
    count: CPNS_DEFAULTS.tiuCount,
    label: `${CPNS_DEFAULTS.tiuCount} soal (Maksimal Resmi TIU)`,
  },
  TKP: {
    count: CPNS_DEFAULTS.tkpCount,
    label: `${CPNS_DEFAULTS.tkpCount} soal (Maksimal Resmi TKP)`,
  },
  MIXED: {
    count: CPNS_DEFAULTS.totalQuestions,
    label: `${CPNS_DEFAULTS.totalQuestions} soal (Standar Resmi SKD)`,
  },
};

const BASE_COUNT_VALUES = [5, 10, 20, 30, 50] as const;

const OFFICIAL_MAX_VALUES = new Set(
  Object.values(OFFICIAL_MAX_COUNT).map((item) => String(item.count)),
);

const DIFFICULTY_ITEMS: Array<{ label: string; value: DifficultyChoice }> = [
  { label: "Campuran", value: "campuran" },
  { label: DIFFICULTY_LABELS.mudah, value: "mudah" },
  { label: DIFFICULTY_LABELS.sedang, value: "sedang" },
  { label: DIFFICULTY_LABELS.sulit, value: "sulit" },
];

export function AiPromptBuilder() {
  const [category, setCategory] = useState<CategoryChoice>("TIU");
  const [format, setFormat] = useState<"json" | "csv">("json");
  const [count, setCount] = useState<string>("10");
  const [difficulty, setDifficulty] = useState<DifficultyChoice>("campuran");
  const [subtopic, setSubtopic] = useState<string>("all");
  const [includeSvgFigural, setIncludeSvgFigural] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const canIncludeSvg = category === "TIU" || category === "MIXED";

  const countItems = useMemo(() => {
    const official = OFFICIAL_MAX_COUNT[category];
    const items = BASE_COUNT_VALUES.map((val) => ({
      label:
        val === official.count ? official.label : `${val} soal`,
      value: String(val),
    }));
    if (!BASE_COUNT_VALUES.some((val) => val === official.count)) {
      items.push({
        label: official.label,
        value: String(official.count),
      });
      items.sort((a, b) => Number(a.value) - Number(b.value));
    }
    return items;
  }, [category]);

  const subtopicItems = useMemo(() => {
    if (category === "MIXED") {
      return [{ label: "Semua subtopik", value: "all" }];
    }
    return [
      { label: "Semua subtopik", value: "all" },
      ...CPNS_SUBTOPICS[category].map((item) => ({
        label: item,
        value: item,
      })),
    ];
  }, [category]);

  const promptText = useMemo(() => {
    const opts: AiPromptOptions = {
      category,
      count: Number(count) || 10,
      subtopic: category !== "MIXED" && subtopic !== "all" ? subtopic : undefined,
      difficulty,
      format,
      includeSvgFigural: canIncludeSvg ? includeSvgFigural : false,
    };
    return buildAiPromptTemplate(opts);
  }, [category, count, subtopic, difficulty, format, canIncludeSvg, includeSvgFigural]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      toast.add({
        title: "Prompt AI disalin",
        description: "Tempel prompt ke ChatGPT, Claude, atau Gemini lalu salin hasilnya ke kolom impor.",
        type: "success",
      });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.add({
        title: "Gagal menyalin prompt",
        description: "Silakan blok teks prompt secara manual lalu tekan Ctrl+C.",
        type: "error",
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <SparklesIcon className="text-primary" />
          Pembuat Prompt AI
        </CardTitle>
        <CardDescription>
          Sesuaikan spesifikasi soal SKD CPNS, salin prompt siap pakai ke AI favorit Anda, lalu tempel output-nya di panel impor.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Kategori Soal</FieldLabel>
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={1}
                className="flex-wrap"
                value={[category]}
                onValueChange={(values) => {
                  const next = values[0] as CategoryChoice | undefined;
                  if (!next) return;
                  if (
                    OFFICIAL_MAX_VALUES.has(count) &&
                    count === String(OFFICIAL_MAX_COUNT[category].count)
                  ) {
                    setCount(String(OFFICIAL_MAX_COUNT[next].count));
                  }
                  setCategory(next);
                  setSubtopic("all");
                }}
              >
                <ToggleGroupItem value="TWK">TWK</ToggleGroupItem>
                <ToggleGroupItem value="TIU">TIU</ToggleGroupItem>
                <ToggleGroupItem value="TKP">TKP</ToggleGroupItem>
                <ToggleGroupItem value="MIXED">Campuran</ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field>
              <FieldLabel>Format Output</FieldLabel>
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={1}
                value={[format]}
                onValueChange={(values) => {
                  const next = values[0] as "json" | "csv" | undefined;
                  if (next) setFormat(next);
                }}
              >
                <ToggleGroupItem value="json">JSON</ToggleGroupItem>
                <ToggleGroupItem value="csv">CSV</ToggleGroupItem>
              </ToggleGroup>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Jumlah Soal</FieldLabel>
              <Select
                items={countItems}
                value={count}
                onValueChange={(value) => {
                  if (value !== null) setCount(value);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Pilih jumlah" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {countItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel>Tingkat Kesulitan</FieldLabel>
              <Select
                items={DIFFICULTY_ITEMS}
                value={difficulty}
                onValueChange={(value) => {
                  if (value !== null) setDifficulty(value as DifficultyChoice);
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

          {category !== "MIXED" && (
            <Field>
              <FieldLabel>Subtopik (Opsional)</FieldLabel>
              <Select
                items={subtopicItems}
                value={subtopic}
                onValueChange={(value) => {
                  if (value !== null) setSubtopic(value);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Semua subtopik" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {subtopicItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}

          {canIncludeSvg && (
            <Field orientation="horizontal" className="justify-between rounded-lg border bg-muted/30 p-3">
              <FieldContent>
                <FieldLabel htmlFor="include-svg-figural">
                  Sertakan contoh SVG figural
                </FieldLabel>
                <FieldDescription>
                  Menambahkan instruksi SVG aman (tanpa script/style/href) untuk soal pola figural TIU.
                </FieldDescription>
              </FieldContent>
              <Switch
                id="include-svg-figural"
                checked={includeSvgFigural}
                onCheckedChange={(checked) => setIncludeSvgFigural(checked)}
              />
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="ai-prompt-preview">Pratinjau Prompt AI</FieldLabel>
            <Textarea
              id="ai-prompt-preview"
              readOnly
              rows={9}
              value={promptText}
              className="bg-muted/40 font-mono text-xs leading-relaxed"
            />
          </Field>
        </FieldGroup>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<a href="/templates/contoh-import-soal.json" download />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            Contoh JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            render={<a href="/templates/contoh-import-soal.csv" download />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            Contoh CSV
          </Button>
        </div>
        <Button type="button" size="sm" onClick={handleCopy}>
          {copied ? (
            <CheckIcon data-icon="inline-start" />
          ) : (
            <CopyIcon data-icon="inline-start" />
          )}
          {copied ? "Tersalin" : "Salin Prompt AI"}
        </Button>
      </CardFooter>
    </Card>
  );
}
