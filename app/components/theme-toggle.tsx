import { useEffect, useState } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

export type ThemeChoice = "system" | "light" | "dark";

function applyTheme(choice: ThemeChoice) {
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

export function ThemeMenuToggle() {
  const { choice, updateChoice } = useThemeChoice();

  const Icon =
    choice === "dark" ? MoonIcon : choice === "light" ? SunIcon : MonitorIcon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Ubah tema tampilan"
            title="Tema tampilan"
          />
        }
      >
        <Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Tema Tampilan</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => updateChoice("system")}>
            <MonitorIcon />
            Ikuti Sistem
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => updateChoice("light")}>
            <SunIcon />
            Mode Terang
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => updateChoice("dark")}>
            <MoonIcon />
            Mode Gelap
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Toggle 2-state ringkas untuk toolbar Exam Runner (beralih instan antara terang/gelap tanpa distraksi).
 */
export function ThemeQuickToggle() {
  const { updateChoice } = useThemeChoice();
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggle = () => {
    const currentlyDark = document.documentElement.classList.contains("dark");
    const targetDark = !currentlyDark;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    updateChoice(targetDark === systemDark ? "system" : targetDark ? "dark" : "light");
    setIsDark(targetDark);
  };

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      aria-label={isDark ? "Beralih ke mode terang" : "Beralih ke mode gelap"}
      title={isDark ? "Mode terang" : "Mode gelap"}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}
