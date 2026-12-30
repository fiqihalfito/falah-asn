import { useEffect, useState } from "react";
import { data, Form, Link, useFetcher, useSearchParams } from "react-router";
import type { Route } from "./+types/users";
import { userContext } from "~/context.server";
import {
  buildPaginationItems,
  DEFAULT_USER_PAGE_SIZE,
  getUserInitials,
  parseUserListParams,
  USER_PAGE_SIZES,
  type AdminUserListParams,
  type UserPageSize,
  type UserRoleFilter,
} from "~/lib/admin-users-shared";
import {
  getPaginatedAdminUsers,
  updateAdminUserRole,
  type AdminUserRow,
  type UpdateUserRoleResult,
} from "~/lib/admin-users.server";
import { formatDateTimeId } from "~/lib/cpns-rules";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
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
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "~/components/ui/input-group";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "~/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  SearchIcon,
  ShieldCheckIcon,
  UserCogIcon,
  UserPlusIcon,
  UserRoundIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";

const PAGE_SIZE_ITEMS = USER_PAGE_SIZES.map((size) => ({
  value: String(size),
  label: `${size} / halaman`,
}));

const ROLE_FILTERS: ReadonlyArray<{ value: UserRoleFilter; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "participant", label: "Peserta" },
  { value: "admin", label: "Admin" },
];

export function meta(): Route.MetaDescriptors {
  return [{ title: "Administrasi Pengguna — Admin Falah ASN" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const currentUser = context.get(userContext)!;
  const filters = parseUserListParams(new URL(request.url).searchParams);
  const result = await getPaginatedAdminUsers(filters);

  return {
    ...result,
    filters,
    currentUserId: currentUser.id,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const currentUser = context.get(userContext)!;
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");
  const userId = String(formData.get("userId") ?? "").trim();
  const nextRole = String(formData.get("nextRole") ?? "");

  if (intent !== "change_role") {
    return data<UpdateUserRoleResult>(
      { ok: false, status: 400, error: "Aksi tidak dikenali." },
      { status: 400 },
    );
  }

  if (!userId || (nextRole !== "admin" && nextRole !== "participant")) {
    return data<UpdateUserRoleResult>(
      { ok: false, status: 400, error: "Data pengguna atau peran tujuan tidak valid." },
      { status: 400 },
    );
  }

  const result = await updateAdminUserRole({
    targetUserId: userId,
    nextRole,
    actorUserId: currentUser.id,
  });

  return data<UpdateUserRoleResult>(result, {
    status: result.ok ? 200 : result.status,
  });
}

function buildSearchParams(
  current: AdminUserListParams,
  overrides: Partial<AdminUserListParams> = {},
): URLSearchParams {
  const merged: AdminUserListParams = { ...current, ...overrides };
  const params = new URLSearchParams();

  if (merged.q.trim()) {
    params.set("q", merged.q.trim());
  }
  if (merged.role !== "ALL") {
    params.set("role", merged.role);
  }
  if (merged.pageSize !== DEFAULT_USER_PAGE_SIZE) {
    params.set("pageSize", String(merged.pageSize));
  }
  if (merged.page > 1) {
    params.set("page", String(merged.page));
  }

  return params;
}

function buildUsersHref(
  current: AdminUserListParams,
  overrides: Partial<AdminUserListParams> = {},
): string {
  const qs = buildSearchParams(current, overrides).toString();
  return qs ? `/admin/users?${qs}` : "/admin/users";
}

export default function AdminUsersPage({ loaderData }: Route.ComponentProps) {
  const { items, pagination, summary, filters, currentUserId } = loaderData;
  const [, setSearchParams] = useSearchParams();
  const fetcher = useFetcher<UpdateUserRoleResult>();
  const [targetUser, setTargetUser] = useState<AdminUserRow | null>(null);

  const isSubmitting = fetcher.state !== "idle";
  const hasActiveFilters = filters.q.length > 0 || filters.role !== "ALL";
  const paginationTokens = buildPaginationItems(pagination.page, pagination.totalPages);

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data) {
      setTargetUser(null);
    }
  }, [fetcher.state, fetcher.data]);

  const navigateWithFilters = (overrides: Partial<AdminUserListParams>) => {
    setSearchParams(buildSearchParams(filters, overrides));
  };

  const handleConfirmRoleChange = () => {
    if (!targetUser) return;
    const nextRole = targetUser.role === "admin" ? "participant" : "admin";
    const formData = new FormData();
    formData.set("intent", "change_role");
    formData.set("userId", targetUser.id);
    formData.set("nextRole", nextRole);
    fetcher.submit(formData, { method: "post" });
  };

  const nextRoleForTarget = targetUser?.role === "admin" ? "participant" : "admin";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Administrasi Pengguna
        </h1>
        <p className="text-sm text-muted-foreground">
          Daftar seluruh pengguna terdaftar diurutkan dari waktu pendaftaran terbaru (WIB).
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card size="sm">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Pengguna
            </CardTitle>
            <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="text-2xl font-semibold tracking-tight tabular-nums">
              {summary.totalUsers.toLocaleString("id-ID")}
            </div>
            <p className="text-xs text-muted-foreground">Seluruh akun terdaftar</p>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Peserta
            </CardTitle>
            <UserRoundIcon className="size-4 shrink-0 text-muted-foreground" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="text-2xl font-semibold tracking-tight tabular-nums">
              {summary.participantCount.toLocaleString("id-ID")}
            </div>
            <p className="text-xs text-muted-foreground">Akun dengan peran peserta</p>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Administrator
            </CardTitle>
            <ShieldCheckIcon className="size-4 shrink-0 text-muted-foreground" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="text-2xl font-semibold tracking-tight tabular-nums">
              {summary.adminCount.toLocaleString("id-ID")}
            </div>
            <p className="text-xs text-muted-foreground">Akun dengan akses admin</p>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Baru 7 Hari Terakhir
            </CardTitle>
            <UserPlusIcon className="size-4 shrink-0 text-muted-foreground" />
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <div className="text-2xl font-semibold tracking-tight tabular-nums">
              {summary.newLast7DaysCount.toLocaleString("id-ID")}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              +{summary.newTodayCount.toLocaleString("id-ID")} hari ini
            </p>
          </CardContent>
        </Card>
      </div>

      {fetcher.data && fetcher.data.ok && (
        <Alert>
          <CheckCircle2Icon />
          <AlertTitle>Peran Pengguna Diperbarui</AlertTitle>
          <AlertDescription>{fetcher.data.message}</AlertDescription>
        </Alert>
      )}

      {fetcher.data && !fetcher.data.ok && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Memperbarui Peran</AlertTitle>
          <AlertDescription>{fetcher.data.error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-col items-stretch gap-4 border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-base">Daftar Pengguna</CardTitle>
              <CardDescription className="tabular-nums">
                {pagination.totalCount.toLocaleString("id-ID")} pengguna ditemukan
                {filters.q ? ` untuk pencarian "${filters.q}"` : ""}
              </CardDescription>
            </div>

            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={1}
              value={[filters.role]}
              onValueChange={(vals) => {
                const next = vals[0] as UserRoleFilter | undefined;
                if (next && next !== filters.role) {
                  navigateWithFilters({ role: next, page: 1 });
                }
              }}
              aria-label="Filter peran pengguna"
            >
              {ROLE_FILTERS.map((roleFilter) => (
                <ToggleGroupItem
                  key={roleFilter.value}
                  value={roleFilter.value}
                  className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:aria-pressed:bg-primary/90"
                >
                  {roleFilter.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Form
              method="get"
              action="/admin/users"
              className="flex w-full items-center gap-2 sm:max-w-md"
            >
              {filters.role !== "ALL" && (
                <input type="hidden" name="role" value={filters.role} />
              )}
              {filters.pageSize !== DEFAULT_USER_PAGE_SIZE && (
                <input
                  type="hidden"
                  name="pageSize"
                  value={String(filters.pageSize)}
                />
              )}
              <InputGroup>
                <InputGroupAddon>
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  key={filters.q}
                  name="q"
                  defaultValue={filters.q}
                  placeholder="Cari nama atau email..."
                  aria-label="Cari nama atau email pengguna"
                />
                {filters.q && (
                  <InputGroupAddon align="inline-end">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      render={<Link to={buildUsersHref(filters, { q: "", page: 1 })} />}
                      nativeButton={false}
                      aria-label="Hapus pencarian"
                    >
                      <XIcon />
                    </Button>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <Button type="submit" variant="outline">
                Cari
              </Button>
            </Form>

            <div className="flex items-center gap-2">
              <span className="text-xs whitespace-nowrap text-muted-foreground">
                Baris per halaman
              </span>
              <Select
                items={PAGE_SIZE_ITEMS}
                value={String(filters.pageSize)}
                onValueChange={(value) => {
                  const next = Number(value) as UserPageSize;
                  if (USER_PAGE_SIZES.includes(next) && next !== filters.pageSize) {
                    navigateWithFilters({ pageSize: next, page: 1 });
                  }
                }}
              >
                <SelectTrigger className="w-36" aria-label="Jumlah pengguna per halaman">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} side="bottom">
                  <SelectGroup>
                    {PAGE_SIZE_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {items.length === 0 ? (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {hasActiveFilters
                    ? "Tidak ada pengguna yang sesuai"
                    : "Belum ada pengguna terdaftar"}
                </EmptyTitle>
                <EmptyDescription>
                  {hasActiveFilters
                    ? "Coba ubah kata kunci pencarian atau filter peran untuk menampilkan pengguna lainnya."
                    : "Pengguna yang mendaftar akan muncul di daftar ini."}
                </EmptyDescription>
              </EmptyHeader>
              {hasActiveFilters && (
                <EmptyContent>
                  <Button
                    variant="outline"
                    render={<Link to="/admin/users" />}
                    nativeButton={false}
                  >
                    Reset Filter
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel daftar pengguna terdaftar"
              className="max-h-[70vh] w-full overflow-auto"
            >
              <table
                data-slot="table"
                className="w-full caption-bottom text-sm"
              >
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow>
                    <TableHead className="pl-4 sm:pl-6">Pengguna</TableHead>
                    <TableHead>Peran</TableHead>
                    <TableHead>Metode Akun</TableHead>
                    <TableHead className="text-right">Aktivitas</TableHead>
                    <TableHead>Waktu Daftar</TableHead>
                    <TableHead className="pr-4 text-right sm:pr-6">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((u) => {
                    const isSelf = u.id === currentUserId;
                    const isProtectedEnvAdmin = u.role === "admin" && u.isEnvAdmin;
                    const isRoleChangeDisabled = isSelf || isProtectedEnvAdmin;
                    const disabledReason = isSelf
                      ? "Anda tidak dapat mengubah peran akun sendiri."
                      : isProtectedEnvAdmin
                        ? "Administrator ini dilindungi oleh konfigurasi sistem (ADMIN_EMAILS)."
                        : undefined;

                    return (
                      <TableRow key={u.id}>
                        <TableCell className="pl-4 sm:pl-6">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar>
                              {u.avatarUrl && (
                                <AvatarImage src={u.avatarUrl} alt={u.name} />
                              )}
                              <AvatarFallback>
                                {getUserInitials(u.name, u.email)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex min-w-0 max-w-60 flex-col gap-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-medium text-foreground">
                                  {u.name}
                                </span>
                                {isSelf && (
                                  <Badge variant="outline" className="shrink-0">
                                    Anda
                                  </Badge>
                                )}
                              </div>
                              <span className="truncate text-xs text-muted-foreground">
                                {u.email}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={u.role === "admin" ? "default" : "secondary"}
                            >
                              {u.role === "admin" ? "Admin" : "Peserta"}
                            </Badge>
                            {u.role === "admin" && u.isEnvAdmin && (
                              <Badge
                                variant="outline"
                                title="Ditetapkan melalui konfigurasi ADMIN_EMAILS"
                              >
                                Sistem
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {u.hasGoogleAccount ? "Google" : "Lokal"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {u.attemptCount.toLocaleString("id-ID")} sesi
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {formatDateTimeId(u.createdAt)}
                        </TableCell>
                        <TableCell className="pr-4 text-right sm:pr-6">
                          <span
                            className="inline-flex"
                            title={disabledReason}
                          >
                            <Button
                              size="sm"
                              variant={u.role === "admin" ? "outline" : "secondary"}
                              disabled={isRoleChangeDisabled}
                              aria-label={
                                disabledReason
                                  ? `${u.role === "admin" ? "Ubah ke Peserta" : "Jadikan Admin"} — ${disabledReason}`
                                  : u.role === "admin"
                                    ? `Ubah ${u.name} ke Peserta`
                                    : `Jadikan ${u.name} sebagai Admin`
                              }
                              onClick={() => setTargetUser(u)}
                            >
                              <UserCogIcon data-icon="inline-start" />
                              {u.role === "admin"
                                ? "Ubah ke Peserta"
                                : "Jadikan Admin"}
                            </Button>
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </table>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-xs text-muted-foreground tabular-nums">
            {pagination.totalCount === 0
              ? "0 pengguna"
              : `Menampilkan ${pagination.startItem.toLocaleString("id-ID")}–${pagination.endItem.toLocaleString("id-ID")} dari ${pagination.totalCount.toLocaleString("id-ID")} pengguna`}
          </p>

          {pagination.totalCount > 0 && (
            <Pagination className="mx-0 w-auto justify-end">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    text="Sebelumnya"
                    to={buildUsersHref(filters, {
                      page: Math.max(1, pagination.page - 1),
                    })}
                    disabled={!pagination.hasPrev}
                  />
                </PaginationItem>

                {paginationTokens.map((token, idx) =>
                  token === "ellipsis" ? (
                    <PaginationItem key={`ellipsis-${idx}`}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={token}>
                      <PaginationLink
                        to={buildUsersHref(filters, { page: token })}
                        isActive={token === pagination.page}
                        aria-label={`Halaman ${token}`}
                      >
                        {token}
                      </PaginationLink>
                    </PaginationItem>
                  ),
                )}

                <PaginationItem>
                  <PaginationNext
                    text="Berikutnya"
                    to={buildUsersHref(filters, {
                      page: Math.min(pagination.totalPages, pagination.page + 1),
                    })}
                    disabled={!pagination.hasNext}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
        </CardFooter>
      </Card>

      <AlertDialog
        open={Boolean(targetUser)}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) setTargetUser(null);
        }}
      >
        <AlertDialogContent>
          {targetUser && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {nextRoleForTarget === "admin"
                    ? "Jadikan Administrator?"
                    : "Ubah Peran ke Peserta?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {nextRoleForTarget === "admin" ? (
                    <>
                      Pengguna <strong>{targetUser.name}</strong> (
                      {targetUser.email}) akan mendapatkan akses penuh ke panel
                      administrator, termasuk mengelola bank soal, paket soal, dan
                      daftar pengguna.
                    </>
                  ) : (
                    <>
                      Akses administrator untuk{" "}
                      <strong>{targetUser.name}</strong> ({targetUser.email}) akan
                      dicabut dan peran diubah menjadi peserta biasa.
                    </>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSubmitting}>Batal</AlertDialogCancel>
                <AlertDialogAction
                  disabled={isSubmitting}
                  onClick={handleConfirmRoleChange}
                >
                  {isSubmitting && <Spinner data-icon="inline-start" />}
                  {nextRoleForTarget === "admin"
                    ? "Ya, Jadikan Admin"
                    : "Ya, Ubah ke Peserta"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
