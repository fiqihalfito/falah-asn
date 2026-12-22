import { Outlet } from "react-router";
import type { Route } from "./+types/layout";
import { userContext } from "~/context.server";
import { requireAuthMiddleware } from "~/lib/auth-middleware.server";
import { AppShell } from "~/components/app-shell";

export const middleware: Route.MiddlewareFunction[] = [requireAuthMiddleware];

export async function loader({ context }: Route.LoaderArgs) {
  const user = context.get(userContext)!;
  return { user };
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  return (
    <AppShell user={loaderData.user}>
      <Outlet />
    </AppShell>
  );
}
