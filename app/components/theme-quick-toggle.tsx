import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "~/components/ui/button";

export type ThemeChoice = "system" | "light" | "dark";

export function applyTheme(choice: ThemeChoice) {
  if (typeof document === "undefined") return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const metaContent = choice === "system" ? "light dark" : choice;
  if (meta) meta.content = metaContent;

  const isDark =
    choice === "dark" ||
    (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", isDark);

  try {
    if (choice === "system") {
      localStorage.removeItem("color-scheme");
    } else {
      localStorage.setItem("color-scheme", choice);
    }
  } catch {
    // Abaikan jika storage diblokir browser
  }
}

export function useThemeChoice() {
  const [choice, setChoice] = useState<ThemeChoice>("system");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("color-scheme");
      if (saved === "light" || saved === "dark") {
        setChoice(saved);
      }
    } catch {
      // ignore
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMqChange = () => {
      let current: string | null = null;
      try {
        current = localStorage.getItem("color-scheme");
      } catch {
        // ignore
      }
      if (!current) {
        document.documentElement.classList.toggle("dark", mq.matches);
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key !== "color-scheme") return;
      const next: ThemeChoice =
        e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
      setChoice(next);
      applyTheme(next);
    };

    mq.addEventListener("change", onMqChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const updateChoice = (next: ThemeChoice) => {
    setChoice(next);
    applyTheme(next);
  };

  return { choice, updateChoice };
}

/**
 * Toggle 2-state ringkas & bebas DropdownMenu (zero Floating UI overhead)
 * untuk landing page dan toolbar Exam Runner. Ikon beralih lewat CSS `.dark`
 * sehingga bebas flicker sebelum hidrasi JS.
 */
export function ThemeQuickToggle({
  size = "icon-sm",
}: {
  size?: "icon" | "icon-sm";
} = {}) {
  const { updateChoice } = useThemeChoice();

  const toggle = () => {
    const currentlyDark = document.documentElement.classList.contains("dark");
    const targetDark = !currentlyDark;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    updateChoice(targetDark === systemDark ? "system" : targetDark ? "dark" : "light");
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size={size}
      onClick={toggle}
      aria-label="Ubah tema terang atau gelap"
      title="Ubah tema tampilan"
    >
      <SunIcon className="hidden dark:block" aria-hidden="true" />
      <MoonIcon className="block dark:hidden" aria-hidden="true" />
    </Button>
  );
}
