import { Link, Form, useLocation } from "react-router";
import { useState } from "react";
import { cn } from "cn";
import type { SafeUser } from "~/lib/session.server";
import { Button } from "~/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import { ThemeMenuToggle } from "./theme-toggle";
import {
  BookOpenCheckIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  ShieldCheckIcon,
} from "lucide-react";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  { to: "/tryouts", label: "Tryout SKD", icon: ClipboardListIcon },
  { to: "/practice", label: "Latihan Topik", icon: BookOpenCheckIcon },
  { to: "/history", label: "Riwayat", icon: HistoryIcon },
];

export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
        <GraduationCapIcon className="size-4.5" />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-sm font-semibold tracking-tight text-foreground">
          Falah ASN
        </span>
        <span className="text-[11px] font-medium text-muted-foreground">
          Simulasi CAT CPNS
        </span>
      </span>
    </span>
  );
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");
}

export function AppShell({
  user,
  children,
}: {
  user: SafeUser;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-40 border-b bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/dashboard" className="outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
              <BrandLogo />
            </Link>

            <nav aria-label="Navigasi utama" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => {
                const active =
                  location.pathname === item.to ||
                  location.pathname.startsWith(`${item.to}/`);
                const Icon = item.icon;
                return (
                  <Button
                    key={item.to}
                    variant={active ? "secondary" : "ghost"}
                    size="sm"
                    render={<Link to={item.to} />}
                    nativeButton={false}
                  >
                    <Icon data-icon="inline-start" />
                    {item.label}
                  </Button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {user.role === "admin" && (
              <Button
                variant="outline"
                size="sm"
                className="hidden sm:inline-flex"
                render={<Link to="/admin" />}
                nativeButton={false}
              >
                <ShieldCheckIcon data-icon="inline-start" />
                Panel Admin
              </Button>
            )}

            <ThemeMenuToggle />

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-2 rounded-full pl-1 pr-2.5"
                    aria-label="Menu akun"
                  />
                }
              >
                <Avatar className="size-7">
                  {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt={user.name} />}
                  <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
                </Avatar>
                <span className="hidden max-w-32 truncate text-sm font-medium sm:inline">
                  {user.name}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="flex flex-col gap-0.5 font-normal">
                    <span className="truncate text-sm font-medium text-foreground">
                      {user.name}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user.email}
                    </span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem render={<Link to="/dashboard" />}>
                    <LayoutDashboardIcon />
                    Dashboard Peserta
                  </DropdownMenuItem>
                  <DropdownMenuItem render={<Link to="/history" />}>
                    <HistoryIcon />
                    Riwayat Ujian
                  </DropdownMenuItem>
                  {user.role === "admin" && (
                    <DropdownMenuItem render={<Link to="/admin" />}>
                      <ShieldCheckIcon />
                      Panel Admin
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <Form method="post" action="/logout">
                  <DropdownMenuItem
                    variant="destructive"
                    nativeButton
                    render={<button type="submit" className="w-full text-left" />}
                  >
                    <LogOutIcon />
                    Keluar
                  </DropdownMenuItem>
                </Form>
              </DropdownMenuContent>
            </DropdownMenu>

            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="md:hidden"
                    aria-label="Buka menu navigasi"
                  />
                }
              >
                <MenuIcon />
              </SheetTrigger>
              <SheetContent side="right" className="w-72">
                <SheetHeader>
                  <SheetTitle>Menu Navigasi</SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-1 px-4">
                  {NAV_ITEMS.map((item) => {
                    const active =
                      location.pathname === item.to ||
                      location.pathname.startsWith(`${item.to}/`);
                    const Icon = item.icon;
                    return (
                      <Button
                        key={item.to}
                        variant={active ? "secondary" : "ghost"}
                        className="justify-start"
                        onClick={() => setMobileOpen(false)}
                        render={<Link to={item.to} />}
                        nativeButton={false}
                      >
                        <Icon data-icon="inline-start" />
                        {item.label}
                      </Button>
                    );
                  })}
                  {user.role === "admin" && (
                    <Button
                      variant="outline"
                      className="mt-2 justify-start"
                      onClick={() => setMobileOpen(false)}
                      render={<Link to="/admin" />}
                      nativeButton={false}
                    >
                      <ShieldCheckIcon data-icon="inline-start" />
                      Panel Admin
                    </Button>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t bg-card/50">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>Falah ASN — Platform Simulasi CAT CPNS sesuai standar SKD terbaru.</p>
          <p>TWK (30) · TIU (35) · TKP (45) · 100 Menit</p>
        </div>
      </footer>
    </div>
  );
}
