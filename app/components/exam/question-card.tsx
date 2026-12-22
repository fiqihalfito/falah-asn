import { cn } from "cn";
import type { PublicExamQuestion } from "~/lib/exam-engine.server";
import type { OptionKey } from "~/lib/cpns-rules";
import { MathContent } from "~/components/math-content";
import { SafeSvg } from "~/components/safe-svg";
import { Badge } from "~/components/ui/badge";
import { CheckIcon } from "lucide-react";

export type FontScale = "sm" | "md" | "lg";

const FONT_SCALE_CLASSES: Record<FontScale, string> = {
  sm: "text-sm leading-relaxed",
  md: "text-base leading-relaxed",
  lg: "text-lg leading-relaxed",
};

type QuestionCardProps = {
  question: PublicExamQuestion;
  totalQuestions: number;
  selectedOriginalKey: OptionKey | null;
  isDoubtful: boolean;
  fontScale: FontScale;
  onSelect: (originalKey: OptionKey) => void;
  antiCheatActive: boolean;
};

export function QuestionCard({
  question,
  totalQuestions,
  selectedOriginalKey,
  isDoubtful,
  fontScale,
  onSelect,
  antiCheatActive,
}: QuestionCardProps) {
  const hasOptionSvg = question.options.some((o) => Boolean(o.svg));

  return (
    <article
      onCopy={antiCheatActive ? (e) => e.preventDefault() : undefined}
      onCut={antiCheatActive ? (e) => e.preventDefault() : undefined}
      onContextMenu={antiCheatActive ? (e) => e.preventDefault() : undefined}
      className={cn(
        "flex flex-col gap-6 rounded-2xl border bg-card p-5 shadow-xs sm:p-8",
        antiCheatActive && "select-none",
      )}
    >
      {/* Header meta soal */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground tabular-nums">
            Soal {question.order} / {totalQuestions}
          </span>
          <Badge variant="secondary">{question.category}</Badge>
          <Badge variant="outline" className="text-muted-foreground">
            {question.subtopic}
          </Badge>
        </div>
        {isDoubtful && (
          <Badge variant="outline" className="border-warning bg-warning/20 text-warning-ink">
            Ditandai Ragu-ragu
          </Badge>
        )}
      </div>

      {/* Stem soal */}
      <div className={cn("w-full text-foreground", FONT_SCALE_CLASSES[fontScale])}>
        <MathContent content={question.stem} />
      </div>

      {/* SVG Figural (jika ada) */}
      {question.stemSvg && (
        <div className="flex items-center justify-center rounded-xl border bg-background p-4 sm:p-6">
          <SafeSvg
            svg={question.stemSvg}
            label={`Ilustrasi soal nomor ${question.order}`}
            className="w-full max-w-xl"
          />
        </div>
      )}

      {/* Cadangan gambar raster opsional */}
      {question.stemImageUrl && (
        <div className="flex items-center justify-center rounded-xl border bg-background p-3">
          <img
            src={question.stemImageUrl}
            alt={`Gambar soal nomor ${question.order}`}
            loading="lazy"
            className="max-h-80 rounded-lg object-contain"
          />
        </div>
      )}

      {/* Kartu Opsi Jawaban A–E */}
      <div
        role="radiogroup"
        aria-label={`Pilihan jawaban soal nomor ${question.order}`}
        className={cn(
          "grid gap-3",
          hasOptionSvg ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1",
        )}
      >
        {question.options.map((opt) => {
          const isSelected = selectedOriginalKey === opt.originalKey;
          return (
            <button
              key={opt.originalKey}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelect(opt.originalKey)}
              className={cn(
                "group flex w-full cursor-pointer items-start gap-3.5 rounded-xl border p-4 text-left transition-all outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                hasOptionSvg && "flex-col items-stretch gap-3",
                isSelected
                  ? "border-primary bg-accent/70 shadow-xs ring-1 ring-primary"
                  : "border-border bg-background hover:border-primary/40 hover:bg-muted/40",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold transition-colors",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground group-hover:border-primary/50",
                  )}
                >
                  {isSelected ? <CheckIcon className="size-4" /> : opt.displayKey}
                </span>
                {hasOptionSvg && (
                  <span className="text-xs font-medium text-muted-foreground">
                    Pilihan {opt.displayKey}
                  </span>
                )}
              </div>

              {opt.svg && (
                <div className="flex items-center justify-center rounded-lg border bg-card p-3">
                  <SafeSvg
                    svg={opt.svg}
                    label={`Pilihan ${opt.displayKey}`}
                    className="min-h-16"
                  />
                </div>
              )}

              {opt.imageUrl && (
                <img
                  src={opt.imageUrl}
                  alt={`Pilihan ${opt.displayKey}`}
                  loading="lazy"
                  className="max-h-36 rounded-md object-contain"
                />
              )}

              <div
                className={cn(
                  "flex-1 pt-1",
                  FONT_SCALE_CLASSES[fontScale],
                  hasOptionSvg && "text-center text-sm text-muted-foreground",
                )}
              >
                <MathContent content={opt.text} inline />
              </div>
            </button>
          );
        })}
      </div>
    </article>
  );
}
