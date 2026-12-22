import { useCallback, useEffect, useRef, useState } from "react";
import {
  data,
  redirect,
  useFetcher,
  useSubmit,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import type { Route } from "./+types/run";
import { userContext } from "~/context.server";
import { requireAuthMiddleware } from "~/lib/auth-middleware.server";
import {
  finalizeAttempt,
  loadActiveExamPayload,
  logAntiCheatEvent,
  saveAttemptAnswer,
} from "~/lib/exam-engine.server";
import type { OptionKey } from "~/lib/cpns-rules";
import { ExamTimer } from "~/components/exam/exam-timer";
import { QuestionCard, type FontScale } from "~/components/exam/question-card";
import { QuestionNavigator } from "~/components/exam/question-navigator";
import { AntiCheatGuard } from "~/components/exam/anti-cheat-guard";
import { ThemeQuickToggle } from "~/components/theme-toggle";
import { toast } from "~/components/ui/toast";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  FlagIcon,
  GridIcon,
  KeyboardIcon,
  Maximize2Icon,
  Minimize2Icon,
  ShieldAlertIcon,
  WifiOffIcon,
} from "lucide-react";

export const middleware: Route.MiddlewareFunction[] = [requireAuthMiddleware];

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `${loaderData?.attempt.title ?? "Ujian CAT"} — Falah ASN` }];
}

/**
 * Jangan revalidate loader ketika auto-save atau log anti-cheat via useFetcher
 * agar performa ringan dan fokus peserta tidak terganggu.
 */
export function shouldRevalidate({
  formMethod,
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const intent = formData?.get("intent");
  if (
    formMethod === "POST" &&
    (intent === "save_answer" || intent === "anti_cheat")
  ) {
    return false;
  }
  return defaultShouldRevalidate;
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  const payload = await loadActiveExamPayload(params.attemptId!, user.id);
  if (!payload) {
    throw data("Sesi ujian tidak ditemukan.", { status: 404 });
  }
  if (payload.kind === "finished") {
    throw redirect(`/results/${payload.attempt.id}`);
  }
  return payload;
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const attemptId = params.attemptId!;
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  if (intent === "save_answer") {
    const questionId = String(formData.get("questionId") ?? "");
    const rawKey = formData.get("selectedOptionKey");
    const selectedOptionKey =
      rawKey === null || rawKey === ""
        ? undefined
        : rawKey === "CLEAR"
          ? null
          : (String(rawKey) as OptionKey);
    const rawDoubt = formData.get("isDoubtful");
    const isDoubtful =
      rawDoubt === null ? undefined : String(rawDoubt) === "true";

    const res = await saveAttemptAnswer({
      attemptId,
      userId: user.id,
      questionId,
      selectedOptionKey,
      isDoubtful,
    });
    return data(res, { status: res.ok ? 200 : res.expired ? 409 : 400 });
  }

  if (intent === "anti_cheat") {
    const type = String(formData.get("type") ?? "visibility_hidden") as
      | "visibility_hidden"
      | "window_blur"
      | "fullscreen_exit"
      | "copy_attempt";
    const res = await logAntiCheatEvent({ attemptId, userId: user.id, type });
    return data(res);
  }

  if (intent === "submit_exam" || intent === "auto_submit") {
    const res = await finalizeAttempt(
      attemptId,
      intent === "auto_submit" ? "expired" : "submitted",
    );
    if (!res.ok) {
      return data({ ok: false, message: res.message }, { status: 400 });
    }
    return redirect(`/results/${attemptId}`);
  }

  return data({ ok: false, message: "Aksi tidak dikenali." }, { status: 400 });
}

export default function ExamRunnerPage({ loaderData }: Route.ComponentProps) {
  const { serverNow, attempt, questions, savedAnswers } = loaderData;
  const saveFetcher = useFetcher<{ ok: boolean; expired?: boolean; message?: string }>();
  const cheatFetcher = useFetcher<{
    ok: boolean;
    tabSwitchCount?: number;
    flaggedCheat?: boolean;
  }>();
  const submit = useSubmit();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState(savedAnswers);
  const [fontScale, setFontScale] = useState<FontScale>("md");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [tabSwitches, setTabSwitches] = useState(attempt.tabSwitchCount);
  const isSubmittingRef = useRef(false);
  const backupKey = `falah_asn_backup_${attempt.id}`;

  // Sinkronisasi state bila ada backup localStorage (misal sinyal sempat putus)
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Redirect bila server menginformasikan waktu sudah habis saat auto-save
  useEffect(() => {
    if (saveFetcher.data?.expired && !isSubmittingRef.current) {
      isSubmittingRef.current = true;
      toast.add({
        type: "info",
        title: "Waktu ujian berakhir",
        description: "Jawaban Anda telah dikumpulkan otomatis.",
      });
      submit({ intent: "auto_submit" }, { method: "post" });
    }
  }, [saveFetcher.data, submit]);

  useEffect(() => {
    if (cheatFetcher.data?.ok && typeof cheatFetcher.data.tabSwitchCount === "number") {
      setTabSwitches(cheatFetcher.data.tabSwitchCount);
    }
  }, [cheatFetcher.data]);

  const currentQuestion = questions[currentIndex];
  const currentAnswer = currentQuestion
    ? answers[currentQuestion.id] ?? { selectedOptionKey: null, isDoubtful: false }
    : { selectedOptionKey: null, isDoubtful: false };

  const persistAnswer = useCallback(
    (questionId: string, patch: { selectedOptionKey?: OptionKey | null; isDoubtful?: boolean }) => {
      setAnswers((prev) => {
        const existing = prev[questionId] ?? { selectedOptionKey: null, isDoubtful: false };
        const updated = {
          selectedOptionKey:
            patch.selectedOptionKey === undefined
              ? existing.selectedOptionKey
              : patch.selectedOptionKey,
          isDoubtful:
            patch.isDoubtful === undefined ? existing.isDoubtful : patch.isDoubtful,
        };
        const nextMap = { ...prev, [questionId]: updated };
        try {
          localStorage.setItem(backupKey, JSON.stringify(nextMap));
        } catch {
          // ignore storage quota errors
        }
        return nextMap;
      });

      const payload: Record<string, string> = {
        intent: "save_answer",
        questionId,
      };
      if (patch.selectedOptionKey !== undefined) {
        payload.selectedOptionKey = patch.selectedOptionKey ?? "CLEAR";
      }
      if (patch.isDoubtful !== undefined) {
        payload.isDoubtful = String(patch.isDoubtful);
      }

      saveFetcher.submit(payload, {
        method: "post",
        defaultShouldRevalidate: false,
      });
    },
    [backupKey, saveFetcher],
  );

  const handleSelectOption = useCallback(
    (originalKey: OptionKey) => {
      if (!currentQuestion) return;
      persistAnswer(currentQuestion.id, { selectedOptionKey: originalKey });
    },
    [currentQuestion, persistAnswer],
  );

  const handleToggleDoubtful = useCallback(() => {
    if (!currentQuestion) return;
    persistAnswer(currentQuestion.id, { isDoubtful: !currentAnswer.isDoubtful });
  }, [currentAnswer.isDoubtful, currentQuestion, persistAnswer]);

  const handleLogCheat = useCallback(
    (type: "visibility_hidden" | "window_blur" | "fullscreen_exit" | "copy_attempt") => {
      cheatFetcher.submit(
        { intent: "anti_cheat", type },
        { method: "post", defaultShouldRevalidate: false },
      );
    },
    [cheatFetcher],
  );

  const handleFinalSubmit = useCallback(
    (auto = false) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      try {
        localStorage.removeItem(backupKey);
      } catch {
        // ignore
      }
      submit(
        { intent: auto ? "auto_submit" : "submit_exam" },
        { method: "post" },
      );
    },
    [backupKey, submit],
  );

  const handleExpire = useCallback(() => {
    toast.add({
      type: "info",
      title: "Waktu ujian telah habis",
      description: "Mengumpulkan jawaban Anda secara otomatis...",
    });
    handleFinalSubmit(true);
  }, [handleFinalSubmit]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast.add({
        type: "info",
        title: "Mode layar penuh tidak tersedia di perangkat ini.",
      });
    }
  };

  // Shortcut keyboard desktop: A–E / 1–5, panah kiri/kanan, R untuk ragu-ragu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (submitOpen || !currentQuestion) return;

      const key = e.key.toLowerCase();
      if (key === "arrowright") {
        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (key === "arrowleft") {
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (key === "r") {
        handleToggleDoubtful();
      } else if (["a", "b", "c", "d", "e"].includes(key)) {
        const idx = "abcde".indexOf(key);
        const opt = currentQuestion.options[idx];
        if (opt) handleSelectOption(opt.originalKey);
      } else if (["1", "2", "3", "4", "5"].includes(key)) {
        const idx = Number(key) - 1;
        const opt = currentQuestion.options[idx];
        if (opt) handleSelectOption(opt.originalKey);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentQuestion, handleSelectOption, handleToggleDoubtful, questions.length, submitOpen]);

  const answeredCount = questions.filter((q) => Boolean(answers[q.id]?.selectedOptionKey)).length;
  const emptyCount = questions.length - answeredCount;
  const doubtfulCount = questions.filter((q) => Boolean(answers[q.id]?.isDoubtful)).length;

  const isSaving = saveFetcher.state !== "idle";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AntiCheatGuard
        enabled={attempt.enableAntiCheat}
        isSubmittingRef={isSubmittingRef}
        maxTabSwitches={attempt.maxTabSwitches}
        initialTabSwitchCount={attempt.tabSwitchCount}
        onLogEvent={handleLogCheat}
      />

      {/* Sticky Distraction-Free Top Bar */}
      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Badge className="shrink-0">{currentQuestion?.category ?? "CAT"}</Badge>
            <div className="flex min-w-0 flex-col leading-tight">
              <h1 className="truncate text-sm font-semibold sm:text-base">
                {attempt.title}
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                {!isOnline ? (
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <WifiOffIcon className="size-3" />
                    Koneksi terputus
                  </span>
                ) : isSaving ? (
                  <span className="inline-flex items-center gap-1">
                    <Spinner className="size-3" />
                    Menyimpan...
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-success">
                    <CheckCircle2Icon className="size-3" />
                    Tersimpan otomatis
                  </span>
                )}
                {attempt.enableAntiCheat && tabSwitches > 0 && (
                  <span
                    className={
                      tabSwitches > attempt.maxTabSwitches
                        ? "inline-flex items-center gap-1 text-warning-ink"
                        : "inline-flex items-center gap-1"
                    }
                  >
                    <ShieldAlertIcon className="size-3" />
                    Pindah tab: {tabSwitches}x
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ExamTimer
              serverNow={serverNow}
              endsAtIso={attempt.endsAt}
              onExpire={handleExpire}
            />

            {/* Comfort controls desktop */}
            <div className="hidden items-center gap-0.5 rounded-lg border bg-background p-0.5 sm:flex">
              <Button
                variant={fontScale === "sm" ? "secondary" : "ghost"}
                size="icon-xs"
                onClick={() => setFontScale("sm")}
                title="Teks kecil"
                aria-label="Perkecil ukuran teks"
              >
                <span className="text-[11px]">A-</span>
              </Button>
              <Button
                variant={fontScale === "md" ? "secondary" : "ghost"}
                size="icon-xs"
                onClick={() => setFontScale("md")}
                title="Teks normal"
                aria-label="Ukuran teks normal"
              >
                <span className="text-xs font-semibold">A</span>
              </Button>
              <Button
                variant={fontScale === "lg" ? "secondary" : "ghost"}
                size="icon-xs"
                onClick={() => setFontScale("lg")}
                title="Teks besar"
                aria-label="Perbesar ukuran teks"
              >
                <span className="text-sm font-semibold">A+</span>
              </Button>
            </div>

            <ThemeQuickToggle />

            <Button
              variant="ghost"
              size="icon-sm"
              className="hidden md:inline-flex"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Keluar layar penuh" : "Layar penuh"}
              title={isFullscreen ? "Keluar layar penuh" : "Mode fokus layar penuh"}
            >
              {isFullscreen ? <Minimize2Icon /> : <Maximize2Icon />}
            </Button>

            <Dialog>
              <DialogTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="hidden lg:inline-flex"
                    aria-label="Pintasan keyboard"
                    title="Pintasan keyboard"
                  />
                }
              >
                <KeyboardIcon />
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Pintasan Keyboard</DialogTitle>
                  <DialogDescription>
                    Navigasi lebih cepat saat mengerjakan soal di laptop/PC.
                  </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-2 text-sm">
                  {[
                    ["A – E atau 1 – 5", "Pilih opsi jawaban"],
                    ["← / →", "Soal sebelumnya / berikutnya"],
                    ["R", "Tandai / batal ragu-ragu"],
                  ].map(([k, desc]) => (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <kbd className="rounded border bg-muted px-2 py-0.5 font-mono text-xs">
                        {k}
                      </kbd>
                      <span className="text-muted-foreground">{desc}</span>
                    </div>
                  ))}
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 pb-24 sm:px-6 lg:grid-cols-12 lg:pb-8">
        {/* Left: Question Canvas */}
        <section className="flex flex-col gap-4 lg:col-span-8 xl:col-span-9">
          {currentQuestion && (
            <QuestionCard
              question={currentQuestion}
              totalQuestions={questions.length}
              selectedOriginalKey={currentAnswer.selectedOptionKey}
              isDoubtful={currentAnswer.isDoubtful}
              fontScale={fontScale}
              onSelect={handleSelectOption}
              antiCheatActive={attempt.enableAntiCheat}
            />
          )}

          {/* Desktop prev / doubtful / next controls */}
          <div className="hidden items-center justify-between gap-3 rounded-xl border bg-card p-3 sm:flex">
            <Button
              variant="outline"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            >
              <ArrowLeftIcon data-icon="inline-start" />
              Sebelumnya
            </Button>

            <Button
              variant={currentAnswer.isDoubtful ? "secondary" : "outline"}
              className={
                currentAnswer.isDoubtful
                  ? "border-warning bg-warning/25 text-warning-ink hover:bg-warning/35"
                  : undefined
              }
              onClick={handleToggleDoubtful}
            >
              <FlagIcon data-icon="inline-start" />
              {currentAnswer.isDoubtful ? "Ragu-ragu (Aktif)" : "Tandai Ragu-ragu"}
            </Button>

            {currentIndex < questions.length - 1 ? (
              <Button
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                Selanjutnya
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            ) : (
              <Button onClick={() => setSubmitOpen(true)}>
                Selesai &amp; Kumpulkan
                <CheckCircle2Icon data-icon="inline-end" />
              </Button>
            )}
          </div>
        </section>

        {/* Right: Sticky Desktop Question Navigator */}
        <aside className="hidden lg:col-span-4 lg:block xl:col-span-3">
          <div className="sticky top-20 rounded-2xl border bg-card p-5 shadow-xs">
            <h2 className="mb-4 text-sm font-semibold">Navigasi Nomor Soal</h2>
            <QuestionNavigator
              questions={questions}
              answers={answers}
              currentIndex={currentIndex}
              onJump={(idx) => setCurrentIndex(idx)}
              onOpenSubmit={() => setSubmitOpen(true)}
            />
          </div>
        </aside>
      </main>

      {/* Mobile Fixed Bottom Control Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-2 border-t bg-card/95 px-3 py-2.5 backdrop-blur-md sm:hidden">
        <Button
          variant="outline"
          size="icon"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          aria-label="Soal sebelumnya"
        >
          <ArrowLeftIcon />
        </Button>

        <Button
          variant={currentAnswer.isDoubtful ? "secondary" : "outline"}
          size="sm"
          className={
            currentAnswer.isDoubtful
              ? "border-warning bg-warning/25 text-warning-ink"
              : undefined
          }
          onClick={handleToggleDoubtful}
        >
          <FlagIcon data-icon="inline-start" />
          Ragu
        </Button>

        <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
          <SheetTrigger render={<Button variant="outline" size="sm" />}>
            <GridIcon data-icon="inline-start" />
            {answeredCount}/{questions.length}
          </SheetTrigger>
          <SheetContent side="bottom" className="h-[80dvh] rounded-t-2xl">
            <SheetHeader>
              <SheetTitle>Navigasi Nomor Soal</SheetTitle>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto px-4 pb-6">
              <QuestionNavigator
                questions={questions}
                answers={answers}
                currentIndex={currentIndex}
                onJump={(idx) => {
                  setCurrentIndex(idx);
                  setMobileNavOpen(false);
                }}
                onOpenSubmit={() => {
                  setMobileNavOpen(false);
                  setSubmitOpen(true);
                }}
              />
            </div>
          </SheetContent>
        </Sheet>

        {currentIndex < questions.length - 1 ? (
          <Button
            size="icon"
            onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
            aria-label="Soal berikutnya"
          >
            <ArrowRightIcon />
          </Button>
        ) : (
          <Button size="sm" onClick={() => setSubmitOpen(true)}>
            Kumpul
          </Button>
        )}
      </div>

      {/* Confirmation Dialog Submit */}
      <AlertDialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kumpulkan Jawaban Ujian?</AlertDialogTitle>
            <AlertDialogDescription>
              Setelah dikumpulkan, sesi ujian akan dikunci dan nilai Anda langsung dihitung di server.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid grid-cols-3 gap-2 rounded-xl border bg-muted/40 p-4 text-center text-sm">
            <div>
              <div className="text-xl font-semibold tabular-nums text-success">
                {answeredCount}
              </div>
              <div className="text-xs text-muted-foreground">Dijawab</div>
            </div>
            <div>
              <div className="text-xl font-semibold tabular-nums text-warning-ink">
                {doubtfulCount}
              </div>
              <div className="text-xs text-muted-foreground">Ragu-ragu</div>
            </div>
            <div>
              <div className="text-xl font-semibold tabular-nums text-destructive">
                {emptyCount}
              </div>
              <div className="text-xs text-muted-foreground">Kosong</div>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Periksa Lagi</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleFinalSubmit(false)}>
              Ya, Kumpulkan Sekarang
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
