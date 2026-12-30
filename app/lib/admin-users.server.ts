import { and, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "~/db";
import { examAttempts, users } from "~/db/schema";
import { isAdminEmail } from "~/lib/env.server";
import {
  fillDailyUserSeries,
  formatWibDateKey,
  getRangeDays,
  type AdminUserListParams,
  type DailyNewUsersSummary,
  type UserGrowthRange,
  type UserPageSize,
} from "./admin-users-shared";

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: "participant" | "admin";
  hasGoogleAccount: boolean;
  isEnvAdmin: boolean;
  attemptCount: number;
  createdAt: string;
}

export interface PaginatedAdminUsersResult {
  items: AdminUserRow[];
  pagination: {
    page: number;
    pageSize: UserPageSize;
    totalCount: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
    startItem: number;
    endItem: number;
  };
  summary: {
    totalUsers: number;
    participantCount: number;
    adminCount: number;
    newTodayCount: number;
    newLast7DaysCount: number;
  };
}

export type UpdateUserRoleResult =
  | { ok: true; userId: string; role: "participant" | "admin"; message: string }
  | { ok: false; status: 400 | 404 | 409; error: string };

const MS_PER_DAY = 86_400_000;

function escapeLikePattern(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

function getWibDayStartUtc(now: Date): Date {
  const todayWibKey = formatWibDateKey(now);
  return new Date(`${todayWibKey}T00:00:00+07:00`);
}

export async function getDailyNewUsers(
  range: UserGrowthRange,
  now: Date = new Date(),
): Promise<DailyNewUsersSummary> {
  const days = getRangeDays(range);
  const todayStartUtc = getWibDayStartUtc(now);
  const rangeStartUtc = new Date(todayStartUtc.getTime() - (days - 1) * MS_PER_DAY);

  const wibDateExpr = sql<string>`to_char(${users.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;

  // Invariant: users.createdAt is written only on INSERT INTO users.
  // Never query sessions or users.updatedAt for new-user growth.
  const rows = await db
    .select({
      date: wibDateExpr,
      count: sql<number>`count(*)::int`,
    })
    .from(users)
    .where(gte(users.createdAt, rangeStartUtc))
    .groupBy(wibDateExpr);

  const points = fillDailyUserSeries(rows, days, now);

  let totalInRange = 0;
  let peakDay: DailyNewUsersSummary["peakDay"] = null;

  for (const point of points) {
    totalInRange += point.count;
    if (point.count > 0 && (!peakDay || point.count > peakDay.count)) {
      peakDay = {
        date: point.date,
        fullDate: point.fullDate,
        count: point.count,
      };
    }
  }

  const todayCount = points[points.length - 1]?.count ?? 0;
  const avgPerDay = days > 0 ? Math.round((totalInRange / days) * 10) / 10 : 0;

  return {
    range,
    days,
    points,
    totalInRange,
    todayCount,
    avgPerDay,
    peakDay,
  };
}

export async function getPaginatedAdminUsers(
  params: AdminUserListParams,
  now: Date = new Date(),
): Promise<PaginatedAdminUsersResult> {
  const conditions: SQL[] = [];
  if (params.role !== "ALL") {
    conditions.push(eq(users.role, params.role));
  }
  if (params.q.length > 0) {
    const pattern = `%${escapeLikePattern(params.q)}%`;
    const searchCondition = or(ilike(users.name, pattern), ilike(users.email, pattern));
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const todayStartUtc = getWibDayStartUtc(now);
  const last7StartUtc = new Date(todayStartUtc.getTime() - 6 * MS_PER_DAY);
  const todayStartIso = todayStartUtc.toISOString();
  const last7StartIso = last7StartUtc.toISOString();

  const [[filteredCountRow], [summaryRow]] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .where(whereClause),
    db
      .select({
        totalUsers: sql<number>`count(*)::int`,
        participantCount: sql<number>`count(*) FILTER (WHERE ${users.role} = 'participant')::int`,
        adminCount: sql<number>`count(*) FILTER (WHERE ${users.role} = 'admin')::int`,
        newTodayCount: sql<number>`count(*) FILTER (WHERE ${users.createdAt} >= ${todayStartIso}::timestamptz)::int`,
        newLast7DaysCount: sql<number>`count(*) FILTER (WHERE ${users.createdAt} >= ${last7StartIso}::timestamptz)::int`,
      })
      .from(users),
  ]);

  const totalCount = filteredCountRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / params.pageSize));
  const safePage = Math.min(Math.max(1, params.page), totalPages);
  const offset = (safePage - 1) * params.pageSize;

  const pageUsers =
    totalCount === 0
      ? []
      : await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            avatarUrl: users.avatarUrl,
            role: users.role,
            googleId: users.googleId,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(whereClause)
          .orderBy(desc(users.createdAt), desc(users.id))
          .limit(params.pageSize)
          .offset(offset);

  const attemptCountByUser = new Map<string, number>();
  if (pageUsers.length > 0) {
    const pageUserIds = pageUsers.map((u) => u.id);
    const attemptRows = await db
      .select({
        userId: examAttempts.userId,
        attemptCount: sql<number>`count(*)::int`,
      })
      .from(examAttempts)
      .where(inArray(examAttempts.userId, pageUserIds))
      .groupBy(examAttempts.userId);

    for (const row of attemptRows) {
      attemptCountByUser.set(row.userId, row.attemptCount);
    }
  }

  const items: AdminUserRow[] = pageUsers.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    avatarUrl: u.avatarUrl,
    role: u.role,
    hasGoogleAccount: Boolean(u.googleId),
    isEnvAdmin: isAdminEmail(u.email),
    attemptCount: attemptCountByUser.get(u.id) ?? 0,
    createdAt: u.createdAt.toISOString(),
  }));

  const startItem = totalCount === 0 ? 0 : offset + 1;
  const endItem = totalCount === 0 ? 0 : Math.min(offset + pageUsers.length, totalCount);

  return {
    items,
    pagination: {
      page: safePage,
      pageSize: params.pageSize,
      totalCount,
      totalPages,
      hasPrev: safePage > 1,
      hasNext: safePage < totalPages,
      startItem,
      endItem,
    },
    summary: {
      totalUsers: summaryRow?.totalUsers ?? 0,
      participantCount: summaryRow?.participantCount ?? 0,
      adminCount: summaryRow?.adminCount ?? 0,
      newTodayCount: summaryRow?.newTodayCount ?? 0,
      newLast7DaysCount: summaryRow?.newLast7DaysCount ?? 0,
    },
  };
}

export async function updateAdminUserRole(params: {
  targetUserId: string;
  nextRole: "participant" | "admin";
  actorUserId: string;
}): Promise<UpdateUserRoleResult> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, params.targetUserId));

    if (!target) {
      return {
        ok: false,
        status: 404,
        error: "Pengguna tidak ditemukan.",
      };
    }

    if (params.targetUserId === params.actorUserId) {
      return {
        ok: false,
        status: 400,
        error: "Tidak dapat mengubah peran akun Anda sendiri.",
      };
    }

    if (params.nextRole === "participant" && isAdminEmail(target.email)) {
      return {
        ok: false,
        status: 409,
        error:
          "Akun ini terdaftar dalam ADMIN_EMAILS pada konfigurasi server dan tidak dapat diturunkan menjadi peserta.",
      };
    }

    if (params.nextRole === "participant" && target.role === "admin") {
      const [adminRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, "admin"));

      if ((adminRow?.count ?? 0) <= 1) {
        return {
          ok: false,
          status: 409,
          error: "Tidak dapat menurunkan admin terakhir yang tersisa.",
        };
      }
    }

    await tx
      .update(users)
      .set({ role: params.nextRole })
      .where(eq(users.id, target.id));

    return {
      ok: true,
      userId: target.id,
      role: params.nextRole,
      message:
        params.nextRole === "admin"
          ? `Peran ${target.name} berhasil diubah menjadi Admin.`
          : `Peran ${target.name} berhasil diubah menjadi Peserta.`,
    };
  });
}
