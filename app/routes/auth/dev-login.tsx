import { data, redirect } from "react-router";
import { eq } from "drizzle-orm";
import type { Route } from "./+types/dev-login";
import { db } from "~/db";
import { users } from "~/db/schema";
import { getEnv } from "~/lib/env.server";
import { createUserSessionResponse } from "~/lib/session.server";

export async function action({ request }: Route.ActionArgs) {
  const env = getEnv();
  if (!env.enableDevAuth) {
    throw data("Dev Quick Login dinonaktifkan.", { status: 404 });
  }

  const formData = await request.formData();
  const role = formData.get("role") === "admin" ? "admin" : "participant";
  const rawNext = String(formData.get("next") ?? "/dashboard");
  const next =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  const targetEmail =
    role === "admin" ? "admin@falah-asn.local" : "budi.santoso@gmail.com";
  const targetName = role === "admin" ? "Admin Falah ASN" : "Budi Santoso";

  let [user] = await db.select().from(users).where(eq(users.email, targetEmail));
  if (!user) {
    [user] = await db
      .insert(users)
      .values({
        email: targetEmail,
        name: targetName,
        role,
      })
      .returning();
  }

  const { headers } = await createUserSessionResponse({
    request,
    userId: user.id,
    redirectTo: next,
  });

  return redirect(role === "admin" && rawNext === "/admin" ? "/admin" : next, {
    headers,
  });
}

export function loader() {
  throw redirect("/login");
}
