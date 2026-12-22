import { useState } from "react";
import { cn } from "cn";
import type { PublicExamQuestion } from "~/lib/exam-engine.server";
import type { OptionKey, QuestionCategory } from "~/lib/cpns-rules";
import { Button } from "~/components/ui/button";
import { Progress } from "~/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { SendIcon } from "lucide-react";

type NavigatorFilter = "ALL" | "EMPTY" | "DOUBTFUL";

type QuestionNavigatorProps = {
  questions: PublicExamQuestion[];
  answers: Record<string, { selectedOptionKey: OptionKey | null; isDoubtful: boolean }>;
  currentIndex: number;
  onJump: (index: number) => void;
  onOpenSubmit: () => void;
};

export function QuestionNavigator({
  questions,
  answers,
  currentIndex,
  onJump,
  onOpenSubmit,
}: QuestionNavigatorProps) {
  const [catTab, setCatTab] = useState<"ALL" | QuestionCategory>("ALL");
  const [filter, setFilter] = useState<NavigatorFilter>("ALL");

  const answeredCount = questions.filter((q) => Boolean(answers[q.id]?.selectedOptionKey)).length;
  const doubtfulCount = questions.filter((q) => Boolean(answers[q.id]?.isDoubtful)).length;
  const emptyCount = questions.length - answeredCount;
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  const filtered = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => {
      if (catTab !== "ALL" && q.category !== catTab) return false;
      const state = answers[q.id];
      if (filter === "EMPTY" && state?.selectedOptionKey) return false;
      if (filter === "DOUBTFUL" && !state?.isDoubtful) return false;
      return true;
    });

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="text-muted-foreground">Progres Pengerjaan</span>
          <span className="tabular-nums text-foreground">
            {answeredCount}/{questions.length} ({progressPct}%)
          </span>
        </div>
        <Progress value={progressPct} />
      </div>

      {/* Ringkasan status */}
      <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
        <button
          type="button"
          onClick={() => setFilter("ALL")}
          className={cn(
            "rounded-lg border px-2 py-1.5 transition-colors",
            filter === "ALL" ? "border-primary bg-accent font-medium" : "hover:bg-muted",
          )}
        >
          <div className="font-semibold tabular-nums text-foreground">{answeredCount}</div>
          <div className="text-muted-foreground">Dijawab</div>
        </button>
        <button
          type="button"
          onClick={() => setFilter(filter === "DOUBTFUL" ? "ALL" : "DOUBTFUL")}
          className={cn(
            "rounded-lg border px-2 py-1.5 transition-colors",
            filter === "DOUBTFUL"
              ? "border-warning bg-warning/25 font-medium"
              : "hover:bg-muted",
          )}
        >
          <div className="font-semibold tabular-nums text-warning-ink">{doubtfulCount}</div>
          <div className="text-muted-foreground">Ragu</div>
        </button>
        <button
          type="button"
          onClick={() => setFilter(filter === "EMPTY" ? "ALL" : "EMPTY")}
          className={cn(
            "rounded-lg border px-2 py-1.5 transition-colors",
            filter === "EMPTY" ? "border-primary bg-muted font-medium" : "hover:bg-muted",
          )}
        >
          <div className="font-semibold tabular-nums text-foreground">{emptyCount}</div>
          <div className="text-muted-foreground">Kosong</div>
        </button>
      </div>

      {/* Tab kategori */}
      <Tabs
        value={catTab}
        onValueChange={(v) => setCatTab(v as "ALL" | QuestionCategory)}
      >
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="ALL">Semua</TabsTrigger>
          <TabsTrigger value="TWK">TWK</TabsTrigger>
          <TabsTrigger value="TIU">TIU</TabsTrigger>
          <TabsTrigger value="TKP">TKP</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Grid nomor */}
      <div className="-mx-1.5 grid max-h-[42vh] grid-cols-5 gap-2 overflow-y-auto p-1.5 sm:max-h-[48vh]">
        {filtered.length === 0 ? (
          <p className="col-span-5 py-6 text-center text-xs text-muted-foreground">
            Tidak ada soal sesuai filter ini.
          </p>
        ) : (
          filtered.map(({ q, idx }) => {
            const state = answers[q.id];
            const isCurrent = idx === currentIndex;
            const isAnswered = Boolean(state?.selectedOptionKey);
            const isDoubtful = Boolean(state?.isDoubtful);

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onJump(idx)}
                aria-label={`Nomor ${q.order}${isDoubtful ? " ragu-ragu" : isAnswered ? " terjawab" : " belum dijawab"}`}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex aspect-square w-full cursor-pointer items-center justify-center rounded-md border text-xs font-semibold tabular-nums transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isDoubtful
                    ? "border-warning bg-warning text-warning-foreground"
                    : isAnswered
                      ? "border-success bg-success text-success-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  isCurrent && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                )}
              >
                {q.order}
              </button>
            );
          })
        )}
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-success" />
          Dijawab
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-warning" />
          Ragu
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border bg-background" />
          Kosong
        </span>
      </div>

      <Button className="mt-auto w-full" onClick={onOpenSubmit}>
        <SendIcon data-icon="inline-start" />
        Selesai &amp; Kumpulkan
      </Button>
    </div>
  );
}
