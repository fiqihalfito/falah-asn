export type UserGrowthRange = "7d" | "14d" | "30d" | "90d";

export const DEFAULT_USER_GROWTH_RANGE: UserGrowthRange = "30d";

export const USER_GROWTH_RANGES: readonly {
  value: UserGrowthRange;
  label: string;
  days: number;
}[] = [
  { value: "7d", label: "7 Hari", days: 7 },
  { value: "14d", label: "14 Hari", days: 14 },
  { value: "30d", label: "30 Hari", days: 30 },
  { value: "90d", label: "90 Hari", days: 90 },
] as const;

export interface DailyNewUserPoint {
  date: string;
  label: string;
  fullDate: string;
  count: number;
}

export interface DailyNewUsersSummary {
  range: UserGrowthRange;
  days: number;
  points: DailyNewUserPoint[];
  totalInRange: number;
  todayCount: number;
  avgPerDay: number;
  peakDay: { date: string; fullDate: string; count: number } | null;
}

export type UserRoleFilter = "ALL" | "participant" | "admin";

export const USER_PAGE_SIZES = [10, 20, 50, 100] as const;
export type UserPageSize = (typeof USER_PAGE_SIZES)[number];
export const DEFAULT_USER_PAGE_SIZE: UserPageSize = 20;

export interface AdminUserListParams {
  page: number;
  pageSize: UserPageSize;
  role: UserRoleFilter;
  q: string;
}

export type PaginationToken = number | "ellipsis";

const MS_PER_DAY = 86_400_000;
const WIB_TIME_ZONE = "Asia/Jakarta";

const wibDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: WIB_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const wibShortLabelFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIME_ZONE,
  day: "numeric",
  month: "short",
});

const wibFullDateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function parseUserGrowthRange(raw: string | null | undefined): UserGrowthRange {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "7d" || normalized === "14d" || normalized === "30d" || normalized === "90d") {
    return normalized;
  }
  return DEFAULT_USER_GROWTH_RANGE;
}

export function getRangeDays(range: UserGrowthRange): number {
  const match = USER_GROWTH_RANGES.find((item) => item.value === range);
  return match ? match.days : 30;
}

export function formatWibDateKey(date: Date): string {
  return wibDateKeyFormatter.format(date);
}

export function fillDailyUserSeries(
  rows: ReadonlyArray<{ date: string; count: number }>,
  days: number,
  now: Date = new Date(),
): DailyNewUserPoint[] {
  const totalDays = Number.isFinite(days) ? Math.max(0, Math.trunc(days)) : 0;
  if (totalDays === 0) return [];

  const countsByDate = new Map<string, number>();
  for (const row of rows) {
    const safeCount = Number.isFinite(row.count) ? Math.max(0, Math.trunc(row.count)) : 0;
    countsByDate.set(row.date, (countsByDate.get(row.date) ?? 0) + safeCount);
  }

  const todayWibKey = formatWibDateKey(now);
  // Anchor at noon WIB so adding/subtracting 24h always lands on the intended calendar date.
  const todayNoonUtcMs = new Date(`${todayWibKey}T12:00:00+07:00`).getTime();

  const points: DailyNewUserPoint[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const currentDate = new Date(todayNoonUtcMs - i * MS_PER_DAY);
    const dateKey = formatWibDateKey(currentDate);
    points.push({
      date: dateKey,
      label: wibShortLabelFormatter.format(currentDate),
      fullDate: wibFullDateFormatter.format(currentDate),
      count: countsByDate.get(dateKey) ?? 0,
    });
  }

  return points;
}

export function parseUserListParams(searchParams: URLSearchParams): AdminUserListParams {
  const rawPage = searchParams.get("page")?.trim() ?? "";
  let page = 1;
  if (/^\d+$/.test(rawPage)) {
    const parsedPage = Number(rawPage);
    if (Number.isSafeInteger(parsedPage) && parsedPage >= 1) {
      page = parsedPage;
    }
  }

  const rawPageSize = searchParams.get("pageSize")?.trim() ?? "";
  let pageSize: UserPageSize = DEFAULT_USER_PAGE_SIZE;
  if (/^\d+$/.test(rawPageSize)) {
    const parsedSize = Number(rawPageSize);
    if ((USER_PAGE_SIZES as readonly number[]).includes(parsedSize)) {
      pageSize = parsedSize as UserPageSize;
    }
  }

  const rawRole = searchParams.get("role")?.trim() ?? "";
  let role: UserRoleFilter = "ALL";
  if (rawRole === "participant" || rawRole === "admin" || rawRole === "ALL") {
    role = rawRole;
  }

  const q = (searchParams.get("q") ?? "").trim();

  return { page, pageSize, role, q };
}

export function buildPaginationItems(
  currentPage: number,
  totalPages: number,
): PaginationToken[] {
  const safeTotal = Number.isFinite(totalPages) ? Math.max(0, Math.trunc(totalPages)) : 0;
  if (safeTotal === 0) return [];

  const safeCurrent = Math.min(
    Math.max(1, Number.isFinite(currentPage) ? Math.trunc(currentPage) : 1),
    safeTotal,
  );

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  if (safeCurrent <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", safeTotal];
  }

  if (safeCurrent >= safeTotal - 3) {
    return [
      1,
      "ellipsis",
      safeTotal - 4,
      safeTotal - 3,
      safeTotal - 2,
      safeTotal - 1,
      safeTotal,
    ];
  }

  return [1, "ellipsis", safeCurrent - 1, safeCurrent, safeCurrent + 1, "ellipsis", safeTotal];
}

export function getUserInitials(name: string, email: string): string {
  const cleanedName = name.trim();
  if (cleanedName.length > 0) {
    const parts = cleanedName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const first = Array.from(parts[0])[0] ?? "";
      const last = Array.from(parts[parts.length - 1])[0] ?? "";
      return (first + last).toUpperCase();
    }
    const chars = Array.from(parts[0]);
    return chars.slice(0, 2).join("").toUpperCase();
  }

  const localPart = email.trim().split("@")[0] ?? "";
  const cleanedEmail = localPart.replace(/[^a-zA-Z0-9._-]/g, "");
  if (cleanedEmail.length > 0) {
    const parts = cleanedEmail.split(/[._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }

  return "?";
}
