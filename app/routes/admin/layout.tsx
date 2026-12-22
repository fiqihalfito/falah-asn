import { Outlet } from "react-router";
import type { Route } from "./+types/layout";
import { userContext } from "~/context.server";
import { requireAdminMiddleware } from "~/lib/auth-middleware.server";
import { AdminShell } from "~/components/admin-shell";

export const middleware: Route.MiddlewareFunction[] = [requireAdminMiddleware];

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  return { user };
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  return (
    <AdminShell user={loaderData.user}>
      <Outlet />
    </AdminShell>
  );
}
