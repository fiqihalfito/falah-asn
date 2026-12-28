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
import {
  ThemeQuickToggle,
  useThemeChoice,
  type ThemeChoice,
} from "./theme-quick-toggle";

export { ThemeQuickToggle, useThemeChoice, type ThemeChoice };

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
        <Icon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Tema Tampilan</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => updateChoice("system")}>
            <MonitorIcon aria-hidden="true" />
            Ikuti Sistem
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => updateChoice("light")}>
            <SunIcon aria-hidden="true" />
            Mode Terang
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => updateChoice("dark")}>
            <MoonIcon aria-hidden="true" />
            Mode Gelap
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
