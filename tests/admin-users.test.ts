import { describe, expect, test } from "bun:test";
import { eq, like } from "drizzle-orm";
import { db } from "~/db";
import { examAttempts, sessions, users } from "~/db/schema";
import {
  buildPaginationItems,
  DEFAULT_USER_GROWTH_RANGE,
  DEFAULT_USER_PAGE_SIZE,
  fillDailyUserSeries,
  formatWibDateKey,
  getRangeDays,
  getUserInitials,
  parseUserGrowthRange,
  parseUserListParams,
} from "~/lib/admin-users-shared";
import {
  getDailyNewUsers,
  getPaginatedAdminUsers,
  updateAdminUserRole,
} from "~/lib/admin-users.server";

describe("admin-users shared helpers", () => {
  test("parseUserGrowthRange and getRangeDays handle valid and invalid values", () => {
    expect(parseUserGrowthRange("7d")).toBe("7d");
    expect(parseUserGrowthRange("14D")).toBe("14d");
    expect(parseUserGrowthRange(" 30d ")).toBe("30d");
    expect(parseUserGrowthRange("90d")).toBe("90d");
    expect(parseUserGrowthRange("365d")).toBe(DEFAULT_USER_GROWTH_RANGE);
    expect(parseUserGrowthRange(null)).toBe(DEFAULT_USER_GROWTH_RANGE);
    expect(parseUserGrowthRange(undefined)).toBe(DEFAULT_USER_GROWTH_RANGE);
    expect(parseUserGrowthRange("")).toBe(DEFAULT_USER_GROWTH_RANGE);

    expect(getRangeDays("7d")).toBe(7);
    expect(getRangeDays("14d")).toBe(14);
    expect(getRangeDays("30d")).toBe(30);
    expect(getRangeDays("90d")).toBe(90);
  });

  test("formatWibDateKey respects Asia/Jakarta timezone across UTC midnight", () => {
    // 2026-12-20T17:30:00Z == 2026-12-21T00:30:00+07:00 (WIB)
    expect(formatWibDateKey(new Date("2026-12-20T17:30:00Z"))).toBe("2026-12-21");
    // 2026-12-20T16:59:59Z == 2026-12-20T23:59:59+07:00 (WIB)
    expect(formatWibDateKey(new Date("2026-12-20T16:59:59Z"))).toBe("2026-12-20");
  });

  test("fillDailyUserSeries produces continuous range, zero-fills gaps, and handles WIB boundary", () => {
    // 2026-12-20T18:00:00Z is 2026-12-21 01:00 WIB
    const now = new Date("2026-12-20T18:00:00Z");
    const points = fillDailyUserSeries(
      [
        { date: "2026-12-17", count: 3 },
        { date: "2026-12-21", count: 5 },
        { date: "2026-12-21", count: 2 },
        { date: "2026-12-01", count: 99 }, // outside window
      ],
      7,
      now,
    );

    expect(points).toHaveLength(7);
    expect(points.map((p) => p.date)).toEqual([
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
    ]);
    expect(points.map((p) => p.count)).toEqual([0, 0, 3, 0, 0, 0, 7]);
    expect(points[6]?.label).toMatch(/21/);
    expect(points[6]?.fullDate).toMatch(/2026/);
  });

  test("fillDailyUserSeries handles empty rows and zero days", () => {
    const now = new Date("2026-12-21T05:00:00Z");
    const points = fillDailyUserSeries([], 5, now);
    expect(points).toHaveLength(5);
    expect(points.every((p) => p.count === 0)).toBe(true);
    expect(fillDailyUserSeries([], 0, now)).toEqual([]);
  });

  test("parseUserListParams clamps invalid and out-of-range values", () => {
    expect(parseUserListParams(new URLSearchParams())).toEqual({
      page: 1,
      pageSize: DEFAULT_USER_PAGE_SIZE,
      role: "ALL",
      q: "",
    });

    expect(
      parseUserListParams(
        new URLSearchParams("page=0&pageSize=999&role=superadmin&q=%20budi%20"),
      ),
    ).toEqual({
      page: 1,
      pageSize: DEFAULT_USER_PAGE_SIZE,
      role: "ALL",
      q: "budi",
    });

    expect(
      parseUserListParams(new URLSearchParams("page=-3&pageSize=50&role=admin&q=test")),
    ).toEqual({
      page: 1,
      pageSize: 50,
      role: "admin",
      q: "test",
    });

    expect(
      parseUserListParams(new URLSearchParams("page=2.5&pageSize=10&role=participant")),
    ).toEqual({
      page: 1,
      pageSize: 10,
      role: "participant",
      q: "",
    });

    expect(
      parseUserListParams(
        new URLSearchParams("page=999999999999999999999999&pageSize=100"),
      ),
    ).toEqual({
      page: 1,
      pageSize: 100,
      role: "ALL",
      q: "",
    });

    expect(parseUserListParams(new URLSearchParams("page=3&pageSize=20")).page).toBe(3);
  });

  test("buildPaginationItems works for small and large page counts", () => {
    expect(buildPaginationItems(1, 0)).toEqual([]);
    expect(buildPaginationItems(1, 1)).toEqual([1]);
    expect(buildPaginationItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(buildPaginationItems(1, 20)).toEqual([1, 2, 3, 4, 5, "ellipsis", 20]);
    expect(buildPaginationItems(4, 20)).toEqual([1, 2, 3, 4, 5, "ellipsis", 20]);
    expect(buildPaginationItems(10, 20)).toEqual([
      1,
      "ellipsis",
      9,
      10,
      11,
      "ellipsis",
      20,
    ]);
    expect(buildPaginationItems(17, 20)).toEqual([
      1,
      "ellipsis",
      16,
      17,
      18,
      19,
      20,
    ]);
    expect(buildPaginationItems(20, 20)).toEqual([
      1,
      "ellipsis",
      16,
      17,
      18,
      19,
      20,
    ]);
  });

  test("getUserInitials formats names and falls back to email", () => {
    expect(getUserInitials("Budi Santoso", "budi@example.com")).toBe("BS");
    expect(getUserInitials("Muhammad Iqbal Pratama", "iqbal@example.com")).toBe("MP");
    expect(getUserInitials("Admin", "admin@example.com")).toBe("AD");
    expect(getUserInitials("  ", "siti.rahma@example.com")).toBe("SR");
    expect(getUserInitials("", "falah@example.com")).toBe("FA");
    expect(getUserInitials("", "")).toBe("?");
  });
});

describe("admin-users DB integration", () => {
  const runTag = `test-admin-users-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const emailPrefix = `${runTag}-`;
  const testEmail = (suffix: string) => `${emailPrefix}${suffix}@example.test`;

  const cleanup = async () => {
    await db.delete(users).where(like(users.email, `${emailPrefix}%`));
  };

  test("getDailyNewUsers counts only user inserts and ignores sessions and updatedAt changes", async () => {
    try {
      const fixedNow = new Date("2026-12-30T10:00:00+07:00");
      const todayKey = formatWibDateKey(fixedNow);

      const oldUserCreatedAt = new Date("2026-12-10T08:00:00+07:00");
      const [oldUser] = await db
        .insert(users)
        .values({
          email: testEmail("old-login"),
          name: "Old Login User",
          role: "participant",
          createdAt: oldUserCreatedAt,
          updatedAt: oldUserCreatedAt,
        })
        .returning({ id: users.id });

      const baseline = await getDailyNewUsers("7d", fixedNow);
      const baselineToday = baseline.todayCount;
      const baselineTotal = baseline.totalInRange;

      // Existing user logs in: create session + update users.updatedAt
      await db.insert(sessions).values({
        userId: oldUser.id,
        tokenHash: `${runTag}-token-hash-1`,
        expiresAt: new Date(fixedNow.getTime() + 86_400_000),
      });
      await db
        .update(users)
        .set({ name: "Old Login User Renamed", updatedAt: fixedNow })
        .where(eq(users.id, oldUser.id));

      const afterExistingLogin = await getDailyNewUsers("7d", fixedNow);
      expect(afterExistingLogin.todayCount).toBe(baselineToday);
      expect(afterExistingLogin.totalInRange).toBe(baselineTotal);

      // New user signup on fixedNow's WIB date
      await db.insert(users).values({
        email: testEmail("new-signup-today"),
        name: "New Signup Today",
        role: "participant",
        createdAt: new Date("2026-12-30T00:30:00+07:00"),
      });
      // New user created at 2026-12-27 23:30 WIB (2026-12-27 16:30 UTC)
      await db.insert(users).values({
        email: testEmail("new-signup-prev"),
        name: "New Signup Prev",
        role: "participant",
        createdAt: new Date("2026-12-27T16:30:00Z"),
      });

      const afterSignups = await getDailyNewUsers("7d", fixedNow);
      expect(afterSignups.todayCount).toBe(baselineToday + 1);
      expect(afterSignups.totalInRange).toBe(baselineTotal + 2);
      const todayPoint = afterSignups.points.find((p) => p.date === todayKey);
      expect(todayPoint?.count).toBe(baselineToday + 1);
      const prevPoint = afterSignups.points.find((p) => p.date === "2026-12-27");
      const baselinePrev = baseline.points.find((p) => p.date === "2026-12-27");
      expect(prevPoint?.count).toBe((baselinePrev?.count ?? 0) + 1);
      expect(afterSignups.peakDay).not.toBeNull();
    } finally {
      await cleanup();
    }
  });

  test("getPaginatedAdminUsers sorts deterministically, filters, paginates without overlap, and counts attempts", async () => {
    try {
      const sameTs = new Date("2026-12-29T12:00:00Z");
      const earlierTs = new Date("2026-12-28T12:00:00Z");
      const latestTs = new Date("2026-12-30T12:00:00Z");

      const inserted = await db
        .insert(users)
        .values([
          {
            id: `${runTag}-id-a`,
            email: testEmail("user-a"),
            name: `${runTag} Alpha`,
            role: "participant",
            createdAt: sameTs,
          },
          {
            id: `${runTag}-id-b`,
            email: testEmail("user-b"),
            name: `${runTag} Beta`,
            role: "participant",
            createdAt: sameTs,
          },
          {
            id: `${runTag}-id-c`,
            email: testEmail("user-c"),
            name: `${runTag} Gamma`,
            role: "admin",
            createdAt: earlierTs,
          },
          {
            id: `${runTag}-id-d`,
            email: testEmail("user-d"),
            name: `${runTag} Delta`,
            role: "participant",
            createdAt: latestTs,
          },
        ])
        .returning({ id: users.id });

      expect(inserted).toHaveLength(4);

      // Give user-d 2 exam attempts, user-a 1 exam attempt
      await db.insert(examAttempts).values([
        {
          userId: `${runTag}-id-d`,
          mode: "practice",
          title: "Latihan 1",
          endsAt: new Date(latestTs.getTime() + 3_600_000),
          questionSnapshot: [],
        },
        {
          userId: `${runTag}-id-d`,
          mode: "practice",
          title: "Latihan 2",
          endsAt: new Date(latestTs.getTime() + 7_200_000),
          questionSnapshot: [],
        },
        {
          userId: `${runTag}-id-a`,
          mode: "practice",
          title: "Latihan 3",
          endsAt: new Date(sameTs.getTime() + 3_600_000),
          questionSnapshot: [],
        },
      ]);

      // Fetch page 1 (2 items per page? Use pageSize=10 to keep valid contract, test pagination via search)
      // Wait: USER_PAGE_SIZES starts at 10, so insert 12 records? We can just test with pageSize=10 on 12 records.
      const extraUsers = Array.from({ length: 8 }, (_, idx) => ({
        id: `${runTag}-extra-${String(idx).padStart(2, "0")}`,
        email: testEmail(`extra-${idx}`),
        name: `${runTag} Extra ${idx}`,
        role: "participant" as const,
        createdAt: new Date(earlierTs.getTime() - (idx + 1) * 60_000),
      }));
      await db.insert(users).values(extraUsers);

      const page1 = await getPaginatedAdminUsers({
        page: 1,
        pageSize: 10,
        role: "ALL",
        q: runTag,
      });
      const page2 = await getPaginatedAdminUsers({
        page: 2,
        pageSize: 10,
        role: "ALL",
        q: runTag,
      });
      const pageOverflow = await getPaginatedAdminUsers({
        page: 99,
        pageSize: 10,
        role: "ALL",
        q: runTag,
      });

      expect(page1.pagination.totalCount).toBe(12);
      expect(page1.pagination.totalPages).toBe(2);
      expect(page1.pagination.hasPrev).toBe(false);
      expect(page1.pagination.hasNext).toBe(true);
      expect(page1.pagination.startItem).toBe(1);
      expect(page1.pagination.endItem).toBe(10);

      expect(page2.pagination.page).toBe(2);
      expect(page2.pagination.hasPrev).toBe(true);
      expect(page2.pagination.hasNext).toBe(false);
      expect(page2.pagination.startItem).toBe(11);
      expect(page2.pagination.endItem).toBe(12);
      expect(pageOverflow.pagination.page).toBe(2);

      // No overlap across pages
      const ids1 = new Set(page1.items.map((i) => i.id));
      const ids2 = new Set(page2.items.map((i) => i.id));
      for (const id of ids2) {
        expect(ids1.has(id)).toBe(false);
      }

      // Strict ordering: latestTs (d), then sameTs tied by id DESC (b before a), then earlierTs (c)
      expect(page1.items.slice(0, 4).map((i) => i.id)).toEqual([
        `${runTag}-id-d`,
        `${runTag}-id-b`,
        `${runTag}-id-a`,
        `${runTag}-id-c`,
      ]);

      // Accurate per-page attemptCount
      expect(page1.items[0]?.attemptCount).toBe(2);
      expect(page1.items[1]?.attemptCount).toBe(0);
      expect(page1.items[2]?.attemptCount).toBe(1);
      expect(page1.items[3]?.attemptCount).toBe(0);

      // Role filter
      const adminOnly = await getPaginatedAdminUsers({
        page: 1,
        pageSize: 10,
        role: "admin",
        q: runTag,
      });
      expect(adminOnly.pagination.totalCount).toBe(1);
      expect(adminOnly.items[0]?.id).toBe(`${runTag}-id-c`);
    } finally {
      await cleanup();
    }
  });

  test("updateAdminUserRole enforces guardrails", async () => {
    const prevAdminEmails = process.env.ADMIN_EMAILS;
    const envAdminEmail = testEmail("env-admin");
    process.env.ADMIN_EMAILS = [prevAdminEmails, envAdminEmail].filter(Boolean).join(",");

    try {
      const [actorAdmin] = await db
        .insert(users)
        .values({
          email: testEmail("actor-admin"),
          name: "Actor Admin",
          role: "admin",
        })
        .returning({ id: users.id });

      const [envAdmin] = await db
        .insert(users)
        .values({
          email: envAdminEmail,
          name: "Env Admin",
          role: "admin",
        })
        .returning({ id: users.id });

      const [participant] = await db
        .insert(users)
        .values({
          email: testEmail("regular-user"),
          name: "Regular User",
          role: "participant",
        })
        .returning({ id: users.id });

      // Non-existent user -> 404
      const notFound = await updateAdminUserRole({
        targetUserId: `${runTag}-does-not-exist`,
        nextRole: "admin",
        actorUserId: actorAdmin.id,
      });
      expect(notFound).toEqual({
        ok: false,
        status: 404,
        error: expect.any(String),
      });

      // Self-change blocked -> 400
      const selfChange = await updateAdminUserRole({
        targetUserId: actorAdmin.id,
        nextRole: "participant",
        actorUserId: actorAdmin.id,
      });
      expect(selfChange).toEqual({
        ok: false,
        status: 400,
        error: "Tidak dapat mengubah peran akun Anda sendiri.",
      });

      // Env admin demotion blocked -> 409
      const envDemote = await updateAdminUserRole({
        targetUserId: envAdmin.id,
        nextRole: "participant",
        actorUserId: actorAdmin.id,
      });
      expect(envDemote.ok).toBe(false);
      if (!envDemote.ok) {
        expect(envDemote.status).toBe(409);
        expect(envDemote.error).toContain("ADMIN_EMAILS");
      }

      // Valid promote & demote
      const promoted = await updateAdminUserRole({
        targetUserId: participant.id,
        nextRole: "admin",
        actorUserId: actorAdmin.id,
      });
      expect(promoted.ok).toBe(true);
      if (promoted.ok) {
        expect(promoted.role).toBe("admin");
      }

      const demoted = await updateAdminUserRole({
        targetUserId: participant.id,
        nextRole: "participant",
        actorUserId: actorAdmin.id,
      });
      expect(demoted.ok).toBe(true);
      if (demoted.ok) {
        expect(demoted.role).toBe("participant");
      }
    } finally {
      if (prevAdminEmails === undefined) {
        delete process.env.ADMIN_EMAILS;
      } else {
        process.env.ADMIN_EMAILS = prevAdminEmails;
      }
      await cleanup();
    }
  });
});
