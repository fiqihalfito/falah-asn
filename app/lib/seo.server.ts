import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "~/db";
import { examPackages, packageQuestions, questions } from "~/db/schema";
import { getEnv } from "~/lib/env.server";
import { normalizeOrigin } from "~/lib/seo";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

function isLocalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return true;
  }
}

/**
 * Menentukan canonical origin situs yang aman untuk SEO (canonical, og:url, sitemap, robots.txt).
 * Di production dengan APP_URL publik, selalu prioritaskan APP_URL agar tahan terhadap Host header spoofing.
 * Jika APP_URL masih localhost, gunakan forwarded host/proto atau origin dari request.
 */
export function resolveSiteOrigin(request: Request): string {
  const { appUrl } = getEnv();
  if (appUrl && !isLocalUrl(appUrl)) {
    return normalizeOrigin(appUrl);
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost && /^[a-z0-9.-]+(?::\d+)?$/i.test(forwardedHost)) {
    const proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : "https";
    return normalizeOrigin(`${proto}://${forwardedHost}`);
  }

  try {
    return normalizeOrigin(new URL(request.url).origin);
  } catch {
    return normalizeOrigin(appUrl || "http://localhost:3000");
  }
}

const wibDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

/**
 * Format tanggal eksplisit ke zona waktu Asia/Jakarta (WIB) agar hasil SSR
 * di server UTC (Docker) identik dengan tampilan browser peserta & Googlebot.
 */
export function formatDateTimeWib(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return `${wibDateFormatter.format(d)} WIB`;
}

export interface LandingPackageRaw {
  id: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  availableFrom: string | null;
  availableUntil: string | null;
  updatedAt: string;
  questionCount: number;
}

export interface LandingPublicSnapshot {
  packages: LandingPackageRaw[];
  totalQuestions: number;
  lastModifiedIso: string;
}

const LANDING_CACHE_FRESH_MS = 30_000;
const LANDING_CACHE_MAX_STALE_MS = 300_000;

let cachedSnapshot: { data: LandingPublicSnapshot; fetchedAt: number } | null = null;
let inflightRefresh: Promise<LandingPublicSnapshot> | null = null;

export function clearLandingPageCache() {
  cachedSnapshot = null;
  inflightRefresh = null;
}

async function fetchLandingPublicSnapshot(): Promise<LandingPublicSnapshot> {
  const now = new Date();

  const [publishedPackages, questionCountRows] = await Promise.all([
    db
      .select({
        id: examPackages.id,
        slug: examPackages.slug,
        title: examPackages.title,
        description: examPackages.description,
        durationMinutes: examPackages.durationMinutes,
        availableFrom: examPackages.availableFrom,
        availableUntil: examPackages.availableUntil,
        updatedAt: examPackages.updatedAt,
        questionCount: sql<number>`count(${packageQuestions.questionId})::int`,
      })
      .from(examPackages)
      .leftJoin(packageQuestions, eq(packageQuestions.packageId, examPackages.id))
      .where(
        and(
          eq(examPackages.status, "published"),
          eq(examPackages.mode, "tryout_skd"),
          or(isNull(examPackages.availableUntil), gt(examPackages.availableUntil, now)),
        ),
      )
      .groupBy(examPackages.id)
      .orderBy(asc(examPackages.availableUntil)),
    db
      .select({
        totalQuestions: sql<number>`count(*)::int`,
        latestUpdatedAt: sql<Date | string | null>`max(${questions.updatedAt})`,
      })
      .from(questions)
      .where(eq(questions.isActive, true)),
  ]);

  const totalQuestions = questionCountRows[0]?.totalQuestions ?? 0;
  const timestamps: number[] = [];
  if (questionCountRows[0]?.latestUpdatedAt) {
    const t = new Date(questionCountRows[0].latestUpdatedAt).getTime();
    if (!Number.isNaN(t)) timestamps.push(t);
  }

  const packages: LandingPackageRaw[] = publishedPackages.map((pkg) => {
    const updatedMs = new Date(pkg.updatedAt).getTime();
    if (!Number.isNaN(updatedMs)) timestamps.push(updatedMs);
    return {
      id: pkg.id,
      slug: pkg.slug,
      title: pkg.title,
      description: pkg.description,
      durationMinutes: pkg.durationMinutes,
      availableFrom: pkg.availableFrom ? new Date(pkg.availableFrom).toISOString() : null,
      availableUntil: pkg.availableUntil ? new Date(pkg.availableUntil).toISOString() : null,
      updatedAt: new Date(pkg.updatedAt).toISOString(),
      questionCount: pkg.questionCount,
    };
  });

  const maxTimestamp = timestamps.length > 0 ? Math.max(...timestamps) : now.getTime();

  return {
    packages,
    totalQuestions,
    lastModifiedIso: new Date(maxTimestamp).toISOString(),
  };
}

/**
 * Mengambil data publik landing page dengan SWR cache in-memory ringan (30s fresh, 5m stale)
 * agar TTFB untuk Googlebot dan pengunjung anonim sangat cepat tanpa membebani PostgreSQL.
 */
export async function getLandingPublicSnapshot(): Promise<LandingPublicSnapshot> {
  const nowMs = Date.now();

  if (cachedSnapshot) {
    const age = nowMs - cachedSnapshot.fetchedAt;
    if (age < LANDING_CACHE_FRESH_MS) {
      return cachedSnapshot.data;
    }
    if (age < LANDING_CACHE_MAX_STALE_MS) {
      if (!inflightRefresh) {
        inflightRefresh = fetchLandingPublicSnapshot()
          .then((data) => {
            cachedSnapshot = { data, fetchedAt: Date.now() };
            return data;
          })
          .catch(() => cachedSnapshot!.data)
          .finally(() => {
            inflightRefresh = null;
          });
      }
      return cachedSnapshot.data;
    }
  }

  if (!inflightRefresh) {
    inflightRefresh = fetchLandingPublicSnapshot()
      .then((data) => {
        cachedSnapshot = { data, fetchedAt: Date.now() };
        return data;
      })
      .finally(() => {
        inflightRefresh = null;
      });
  }

  return inflightRefresh;
}
