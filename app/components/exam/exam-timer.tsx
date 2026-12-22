import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { formatDurationId } from "~/lib/cpns-rules";
import { ClockIcon } from "lucide-react";

type ExamTimerProps = {
  serverNow: number;
  endsAtIso: string;
  onExpire: () => void;
};

/**
 * Timer server-synced tanpa SSE:
 * Browser menghitung clockOffset sekali dari serverNow, lalu tick lokal terhadap endsAt.
 */
export function ExamTimer({ serverNow, endsAtIso, onExpire }: ExamTimerProps) {
  const offsetRef = useRef<number>(serverNow - Date.now());
  const endsAtMs = new Date(endsAtIso).getTime();
  const expiredFiredRef = useRef(false);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil((endsAtMs - serverNow) / 1000)),
  );

  useEffect(() => {
    offsetRef.current = serverNow - Date.now();
  }, [serverNow]);

  useEffect(() => {
    const tick = () => {
      const estimatedServerNow = Date.now() + offsetRef.current;
      const diffMs = endsAtMs - estimatedServerNow;
      const nextSeconds = Math.max(0, Math.ceil(diffMs / 1000));
      setRemainingSeconds(nextSeconds);

      if (diffMs <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpire();
      }
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [endsAtMs, onExpire]);

  const isCritical = remainingSeconds <= 180; // < 3 menit
  const isWarning = !isCritical && remainingSeconds <= 600; // < 10 menit

  return (
    <div
      role="timer"
      aria-live={isCritical ? "polite" : "off"}
      aria-label={`Sisa waktu ${formatDurationId(remainingSeconds)}`}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums transition-colors sm:text-base",
        isCritical
          ? "animate-pulse border-destructive bg-destructive/15 text-destructive"
          : isWarning
            ? "border-warning bg-warning/20 text-warning-ink"
            : "border-border bg-background text-foreground",
      )}
    >
      <ClockIcon className="size-4 shrink-0" />
      <span>{formatDurationId(remainingSeconds)}</span>
    </div>
  );
}
