import { redirect } from "react-router";
import type { Route } from "./+types/logout";
import { revokeSessionFromRequest } from "~/lib/session.server";

export async function action({ request }: Route.ActionArgs) {
  const headers = await revokeSessionFromRequest(request);
  return redirect("/", { headers });
}

export function loader() {
  return redirect("/");
}
