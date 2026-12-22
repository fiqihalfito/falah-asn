import { useEffect, useRef } from "react";
import { useBlocker } from "react-router";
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

type AntiCheatGuardProps = {
  enabled: boolean;
  isSubmittingRef: React.RefObject<boolean>;
  maxTabSwitches: number;
  initialTabSwitchCount: number;
  onLogEvent: (
    type: "visibility_hidden" | "window_blur" | "fullscreen_exit" | "copy_attempt",
  ) => void;
};

/**
 * Proteksi ujian non-destruktif:
 * - `beforeunload` + `useBlocker` mencegah keluar tab / tekan Back tanpa sengaja.
 * - `visibilitychange` & `window.blur` mencatat perpindahan tab (debounce 1.5s agar tidak double count).
 * - Menampilkan peringatan ringan + jumlah pindah tab; melewati batas cukup ditandai tanpa menghentikan ujian.
 */
export function AntiCheatGuard({
  enabled,
  isSubmittingRef,
  maxTabSwitches,
  initialTabSwitchCount,
  onLogEvent,
}: AntiCheatGuardProps) {
  const countRef = useRef(initialTabSwitchCount);
  const lastLogMsRef = useRef(0);

  // 1. Blokir tutup tab / refresh browser tidak sengaja
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSubmittingRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isSubmittingRef]);

  // 2. Blokir navigasi internal / tombol Back React Router
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !isSubmittingRef.current &&
      currentLocation.pathname !== nextLocation.pathname,
  );

  // 3. Pantau pindah tab browser (HANYA visibilitychange agar tidak false-positive saat navigasi internal)
  useEffect(() => {
    if (!enabled) return;

    const onVisibility = () => {
      if (!document.hidden || isSubmittingRef.current) return;
      const now = Date.now();
      if (now - lastLogMsRef.current < 1500) return;
      lastLogMsRef.current = now;

      countRef.current += 1;
      onLogEvent("visibility_hidden");

      if (countRef.current > maxTabSwitches) {
        toast.add({
          type: "warning",
          title: `Anda berpindah tab browser: ${countRef.current} kali`,
          description:
            "Aktivitas meninggalkan tab ujian ditandai untuk tinjauan admin, namun ujian Anda tetap berjalan normal.",
        });
      } else {
        toast.add({
          type: "warning",
          title: `Peringatan: Meninggalkan Tab Ujian (${countRef.current}/${maxTabSwitches})`,
          description:
            "Harap tetap di tab browser ujian ini. Navigasi nomor soal & filter tidak memicu peringatan.",
        });
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, isSubmittingRef, maxTabSwitches, onLogEvent]);

  return (
    <AlertDialog open={blocker.state === "blocked"}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Keluar dari Halaman Ujian?</AlertDialogTitle>
          <AlertDialogDescription>
            Timer ujian Anda tetap berjalan di server meskipun Anda meninggalkan halaman ini.
            Seluruh jawaban yang sudah dipilih telah tersimpan otomatis dan Anda dapat kembali kapan saja sebelum waktu habis.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.reset?.()}>
            Tetap di Ujian
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => blocker.proceed?.()}>
            Keluar Sementara
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
