import { afterEach, describe, expect, test } from "bun:test";
import {
  buildHomeJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  DEFAULT_OG_IMAGE_PATH,
  HOME_FAQ_ITEMS,
  HOME_SEO,
  toAbsoluteUrl,
} from "~/lib/seo";
import { formatDateTimeWib, resolveSiteOrigin } from "~/lib/seo.server";
import { loader as robotsLoader } from "~/routes/robots.txt";
import { meta as homeMeta } from "~/routes/home";
import { headers as loginHeaders, meta as loginMeta } from "~/routes/auth/login";

const originalAppUrl = process.env.APP_URL;

afterEach(() => {
  if (originalAppUrl === undefined) {
    delete process.env.APP_URL;
  } else {
    process.env.APP_URL = originalAppUrl;
  }
});

describe("SEO utilities & landing page metadata", () => {
  test("HOME_SEO title and description fit Google SERP length guidelines", () => {
    expect(HOME_SEO.title.length).toBeGreaterThanOrEqual(30);
    expect(HOME_SEO.title.length).toBeLessThanOrEqual(60);
    expect(HOME_SEO.description.length).toBeGreaterThanOrEqual(120);
    expect(HOME_SEO.description.length).toBeLessThanOrEqual(160);
  });

  test("toAbsoluteUrl joins origin and path without double slashes", () => {
    expect(toAbsoluteUrl("https://falahasn.id/", "/og-image.jpg")).toBe(
      "https://falahasn.id/og-image.jpg",
    );
    expect(toAbsoluteUrl("https://falahasn.id", "sitemap.xml")).toBe(
      "https://falahasn.id/sitemap.xml",
    );
    expect(toAbsoluteUrl("https://falahasn.id", "https://cdn.example.com/a.png")).toBe(
      "https://cdn.example.com/a.png",
    );
  });

  test("buildHomeJsonLd generates valid Schema.org graph matching visible FAQ", () => {
    const ld = buildHomeJsonLd({
      origin: "https://falahasn.id/",
      totalQuestions: 250,
    });

    expect(ld["@context"]).toBe("https://schema.org");
    const graph = ld["@graph"] as Array<Record<string, unknown>>;
    expect(Array.isArray(graph)).toBe(true);

    const types = graph.map((node) => node["@type"]);
    expect(types).toEqual([
      "Organization",
      "WebSite",
      "WebPage",
      "WebApplication",
      "FAQPage",
    ]);

    const app = graph.find((n) => n["@type"] === "WebApplication")!;
    expect(app.url).toBe("https://falahasn.id/");
    expect(app.isAccessibleForFree).toBe(true);
    expect(app.offers).toEqual({
      "@type": "Offer",
      price: "0",
      priceCurrency: "IDR",
    });

    const faq = graph.find((n) => n["@type"] === "FAQPage")!;
    const entities = faq.mainEntity as Array<Record<string, unknown>>;
    expect(entities.length).toBe(HOME_FAQ_ITEMS.length);
    for (let i = 0; i < HOME_FAQ_ITEMS.length; i++) {
      expect(entities[i].name).toBe(HOME_FAQ_ITEMS[i].question);
      expect((entities[i].acceptedAnswer as Record<string, unknown>).text).toBe(
        HOME_FAQ_ITEMS[i].answer,
      );
    }
  });

  test("buildRobotsTxt allows landing page, blocks auth-gated routes, and points to sitemap", () => {
    const txt = buildRobotsTxt("https://falahasn.id");
    expect(txt).toContain("User-agent: *");
    expect(txt).toContain("Allow: /");
    expect(txt).toContain("Disallow: /admin");
    expect(txt).toContain("Disallow: /dashboard");
    expect(txt).toContain("Disallow: /exam/");
    expect(txt).toContain("Disallow: /tryouts");
    // /login harus tetap dapat di-crawl agar Googlebot membaca meta noindex
    expect(txt).not.toContain("Disallow: /login");
    expect(txt).toContain("Sitemap: https://falahasn.id/sitemap.xml");
  });

  test("buildSitemapXml outputs valid escaped XML", () => {
    const xml = buildSitemapXml([
      {
        loc: "https://falahasn.id/",
        lastmod: "2026-12-28T04:00:00.000Z",
        changefreq: "daily",
        priority: "1.0",
      },
    ]);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>https://falahasn.id/</loc>");
    expect(xml).toContain("<lastmod>2026-12-28T04:00:00.000Z</lastmod>");
    expect(xml).toContain("<priority>1.0</priority>");
  });

  test("resolveSiteOrigin prioritizes public APP_URL and falls back to forwarded/request origin locally", () => {
    process.env.APP_URL = "https://falahasn.id/";
    const spoofedReq = new Request("http://evil.example.com/", {
      headers: { "x-forwarded-host": "evil.example.com", "x-forwarded-proto": "https" },
    });
    expect(resolveSiteOrigin(spoofedReq)).toBe("https://falahasn.id");

    process.env.APP_URL = "http://localhost:3000";
    const proxiedReq = new Request("http://localhost:3000/", {
      headers: { "x-forwarded-host": "staging.falahasn.id", "x-forwarded-proto": "https" },
    });
    expect(resolveSiteOrigin(proxiedReq)).toBe("https://staging.falahasn.id");

    const localReq = new Request("http://localhost:5173/");
    expect(resolveSiteOrigin(localReq)).toBe("http://localhost:5173");
  });

  test("formatDateTimeWib formats consistently in Asia/Jakarta timezone", () => {
    const formatted = formatDateTimeWib("2026-08-17T03:00:00.000Z");
    expect(formatted).toContain("10.00");
    expect(formatted).toContain("WIB");
    expect(formatted).toContain("2026");
  });

  test("robots.txt route loader responds with text/plain and cache headers", () => {
    process.env.APP_URL = "https://falahasn.id";
    const res = robotsLoader({
      request: new Request("https://falahasn.id/robots.txt"),
      params: {},
      context: {} as never,
    } as never);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    expect(res.headers.get("Cache-Control")).toContain("public");
  });

  test("home meta produces canonical, absolute OG/Twitter URLs, robots, and JSON-LD", () => {
    const descriptors = homeMeta({
      loaderData: {
        origin: "https://falahasn.id",
        isAuthenticated: false,
        currentYear: 2026,
        featuredPackage: null,
        openPackages: [],
        totalQuestions: 150,
      },
    } as never);

    expect(descriptors).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://falahasn.id/",
    });
    expect(descriptors).toContainEqual({
      property: "og:url",
      content: "https://falahasn.id/",
    });
    expect(descriptors).toContainEqual({
      property: "og:image",
      content: `https://falahasn.id${DEFAULT_OG_IMAGE_PATH}`,
    });
    expect(descriptors).toContainEqual({
      name: "twitter:image",
      content: `https://falahasn.id${DEFAULT_OG_IMAGE_PATH}`,
    });
    expect(descriptors).toContainEqual({
      name: "robots",
      content:
        "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
    });

    const jsonLdEntry = descriptors.find(
      (d) => typeof d === "object" && d !== null && "script:ld+json" in d,
    );
    expect(jsonLdEntry).toBeDefined();
  });

  test("login route emits noindex, follow in both meta and HTTP headers", () => {
    const descriptors = loginMeta();
    expect(descriptors).toContainEqual({ name: "robots", content: "noindex, follow" });
    const hdrs = loginHeaders() as Record<string, string>;
    expect(hdrs["X-Robots-Tag"]).toBe("noindex, follow");
  });
});
