import type { Route } from "./+types/robots.txt";
import { buildRobotsTxt } from "~/lib/seo";
import { resolveSiteOrigin } from "~/lib/seo.server";

export function loader({ request }: Route.LoaderArgs) {
  const origin = resolveSiteOrigin(request);
  const body = buildRobotsTxt(origin);

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
