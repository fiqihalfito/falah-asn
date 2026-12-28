import type { Route } from "./+types/sitemap.xml";
import { buildSitemapXml } from "~/lib/seo";
import { getLandingPublicSnapshot, resolveSiteOrigin } from "~/lib/seo.server";

export async function loader({ request }: Route.LoaderArgs) {
  const origin = resolveSiteOrigin(request);

  let lastmod: string;
  try {
    const snapshot = await getLandingPublicSnapshot();
    lastmod = snapshot.lastModifiedIso;
  } catch {
    lastmod = new Date().toISOString();
  }

  const xml = buildSitemapXml([
    {
      loc: `${origin}/`,
      lastmod,
      changefreq: "daily",
      priority: "1.0",
    },
  ]);

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
