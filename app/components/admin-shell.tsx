import { Form, Link, useLocation } from "react-router";
import type { SafeUser } from "~/lib/session.server";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "~/components/ui/sidebar";
import { Separator } from "~/components/ui/separator";
import { Button } from "~/components/ui/button";
import { BrandLogo } from "./app-shell";
import { ThemeMenuToggle } from "./theme-toggle";
import {
  ArrowLeftIcon,
  ClipboardListIcon,
  DatabaseIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  SparklesIcon,
  UsersIcon,
} from "lucide-react";

const ADMIN_LINKS = [
  { to: "/admin", label: "Ringkasan", icon: LayoutDashboardIcon, exact: true },
  { to: "/admin/questions", label: "Bank Soal", icon: DatabaseIcon, exact: false },
  { to: "/admin/questions/import", label: "Impor & Review AI", icon: SparklesIcon, exact: true },
  { to: "/admin/packages", label: "Paket Soal", icon: ClipboardListIcon, exact: false },
  { to: "/admin/users", label: "Pengguna", icon: UsersIcon, exact: false },
];

export function AdminShell({
  user,
  title,
  children,
}: {
  user: SafeUser;
  title?: string;
  children: React.ReactNode;
}) {
  const location = useLocation();

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="border-b px-3 py-3">
          <Link to="/admin" className="inline-flex rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <BrandLogo />
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Administrasi CAT</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {ADMIN_LINKS.map((item) => {
                  const isActive = item.exact
                    ? location.pathname === item.to
                    : location.pathname === item.to ||
                      (location.pathname.startsWith(`${item.to}/`) &&
                        !(
                          item.to === "/admin/questions" &&
                          location.pathname.startsWith("/admin/questions/import")
                        ));
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        isActive={isActive}
                        render={<Link to={item.to} />}
                      >
                        <Icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Mode Peserta</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton render={<Link to="/dashboard" />}>
                    <ArrowLeftIcon />
                    <span>Kembali ke Dashboard</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="border-t p-3">
          <div className="flex flex-col gap-2 text-xs">
            <div className="flex flex-col gap-0.5 px-1">
              <span className="truncate font-medium text-foreground">{user.name}</span>
              <span className="truncate text-muted-foreground">{user.email}</span>
            </div>
            <Form method="post" action="/logout">
              <Button variant="outline" size="sm" type="submit" className="w-full justify-start">
                <LogOutIcon data-icon="inline-start" />
                Keluar
              </Button>
            </Form>
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b bg-card/85 px-4 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-5" />
            <span className="text-sm font-medium text-foreground">
              {title ?? "Panel Administrator"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeMenuToggle />
          </div>
        </header>
        <div className="flex-1 p-4 sm:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
