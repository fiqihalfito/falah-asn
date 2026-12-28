import { describe, expect, test } from "bun:test";
import {
  autoPickSkdQuestions,
  canRevealExplanation,
  compareLeaderboardEntries,
  computeAttemptEndsAt,
  CPNS_SUBTOPICS,
  evaluatePassingGrade,
  isWithinGracePeriod,
  PRACTICE_DEFAULTS,
  sortQuestionIdsByCategory,
  validateOptionScores,
  validatePackageComposition,
  validateSkdPackageComposition,
  type PackageQuestionCandidate,
  type QuestionCategory,
  type QuestionDifficulty,
} from "~/lib/cpns-rules";

describe("cpns-rules", () => {
  test("evaluatePassingGrade evaluates TWK/TIU/TKP thresholds accurately", () => {
    const pass = evaluatePassingGrade(
      { twkScore: 65, tiuScore: 80, tkpScore: 166 },
      { twkPassingGrade: 65, tiuPassingGrade: 80, tkpPassingGrade: 166 },
    );
    expect(pass.passedAll).toBe(true);
    expect(pass.totalScore).toBe(311);

    const failTiu = evaluatePassingGrade(
      { twkScore: 120, tiuScore: 75, tkpScore: 200 },
      { twkPassingGrade: 65, tiuPassingGrade: 80, tkpPassingGrade: 166 },
    );
    expect(failTiu.passedTwk).toBe(true);
    expect(failTiu.passedTiu).toBe(false);
    expect(failTiu.passedTkp).toBe(true);
    expect(failTiu.passedAll).toBe(false);
  });

  test("validateOptionScores enforces TWK/TIU (+5/0) and TKP (unique 1..5)", () => {
    expect(
      validateOptionScores("TWK", [
        { key: "A", score: 0 },
        { key: "B", score: 5 },
        { key: "C", score: 0 },
        { key: "D", score: 0 },
        { key: "E", score: 0 },
      ]).valid,
    ).toBe(true);

    expect(
      validateOptionScores("TIU", [
        { key: "A", score: 5 },
        { key: "B", score: 5 },
        { key: "C", score: 0 },
        { key: "D", score: 0 },
        { key: "E", score: 0 },
      ]).valid,
    ).toBe(false);

    expect(
      validateOptionScores("TKP", [
        { key: "A", score: 3 },
        { key: "B", score: 1 },
        { key: "C", score: 5 },
        { key: "D", score: 2 },
        { key: "E", score: 4 },
      ]).valid,
    ).toBe(true);

    expect(
      validateOptionScores("TKP", [
        { key: "A", score: 5 },
        { key: "B", score: 5 },
        { key: "C", score: 3 },
        { key: "D", score: 2 },
        { key: "E", score: 1 },
      ]).valid,
    ).toBe(false);
  });

  test("compareLeaderboardEntries applies official BKN tie-breaker order", () => {
    const entries = [
      {
        attemptId: "fail-high-total",
        passedAll: false,
        totalScore: 410,
        tkpScore: 200,
        tiuScore: 150,
        twkScore: 60,
        submittedAt: "2026-12-20T10:00:00Z",
      },
      {
        attemptId: "pass-lower-tkp",
        passedAll: true,
        totalScore: 390,
        tkpScore: 180,
        tiuScore: 120,
        twkScore: 90,
        submittedAt: "2026-12-20T10:00:00Z",
      },
      {
        attemptId: "pass-higher-tkp-slower",
        passedAll: true,
        totalScore: 390,
        tkpScore: 190,
        tiuScore: 110,
        twkScore: 90,
        submittedAt: "2026-12-20T10:05:00Z",
      },
      {
        attemptId: "pass-higher-tkp-faster",
        passedAll: true,
        totalScore: 390,
        tkpScore: 190,
        tiuScore: 110,
        twkScore: 90,
        submittedAt: "2026-12-20T10:02:00Z",
      },
    ];

    entries.sort(compareLeaderboardEntries);
    expect(entries.map((e) => e.attemptId)).toEqual([
      "pass-higher-tkp-faster",
      "pass-higher-tkp-slower",
      "pass-lower-tkp",
      "fail-high-total",
    ]);
  });

  test("computeAttemptEndsAt truncates timer when starting near end of tryout period", () => {
    const startedAt = new Date("2026-12-21T10:00:00Z");
    const farEnd = new Date("2026-12-30T23:59:00Z");
    const normal = computeAttemptEndsAt({
      startedAt,
      durationMinutes: 100,
      availableUntil: farEnd,
      enforceHardCutoff: true,
    });
    expect(normal.cutoffTruncated).toBe(false);
    expect(normal.endsAt.toISOString()).toBe("2026-12-21T11:40:00.000Z");

    const nearEnd = new Date("2026-12-21T10:42:00Z");
    const truncated = computeAttemptEndsAt({
      startedAt,
      durationMinutes: 100,
      availableUntil: nearEnd,
      enforceHardCutoff: true,
    });
    expect(truncated.cutoffTruncated).toBe(true);
    expect(truncated.endsAt.toISOString()).toBe("2026-12-21T10:42:00.000Z");

    expect(isWithinGracePeriod(normal.endsAt.getTime() + 2000, normal.endsAt.getTime())).toBe(true);
    expect(isWithinGracePeriod(normal.endsAt.getTime() + 5000, normal.endsAt.getTime())).toBe(false);
  });

  test("canRevealExplanation honors after_submit and after_period_end policies", () => {
    const future = new Date("2027-01-01T00:00:00Z");
    const past = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-12-21T00:00:00Z");

    expect(
      canRevealExplanation({
        mode: "tryout_skd",
        status: "in_progress",
        revealPolicy: "after_submit",
        now,
      }).allowed,
    ).toBe(false);

    expect(
      canRevealExplanation({
        mode: "tryout_skd",
        status: "submitted",
        revealPolicy: "after_period_end",
        availableUntil: future,
        now,
      }).allowed,
    ).toBe(false);

    expect(
      canRevealExplanation({
        mode: "tryout_skd",
        status: "submitted",
        revealPolicy: "after_period_end",
        availableUntil: past,
        now,
      }).allowed,
    ).toBe(true);
  });

  test("validateSkdPackageComposition enforces exact 30/35/45 for published and caps draft/archived", () => {
    const exact = { TWK: 30, TIU: 35, TKP: 45 };
    const incomplete = { TWK: 25, TIU: 35, TKP: 40 };
    const overLimit = { TWK: 31, TIU: 35, TKP: 45 };

    expect(validateSkdPackageComposition(exact, "published").valid).toBe(true);
    expect(validateSkdPackageComposition(exact, "draft").valid).toBe(true);

    expect(validateSkdPackageComposition(incomplete, "draft").valid).toBe(true);
    expect(validateSkdPackageComposition(incomplete, "archived").valid).toBe(true);

    const publishedIncomplete = validateSkdPackageComposition(incomplete, "published");
    expect(publishedIncomplete.valid).toBe(false);
    if (!publishedIncomplete.valid) {
      expect(publishedIncomplete.message).toContain("TWK 25/30");
      expect(publishedIncomplete.message).toContain("TKP 40/45");
    }

    for (const status of ["draft", "published", "archived"] as const) {
      const result = validateSkdPackageComposition(overLimit, status);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.message).toContain("TWK 31/30");
      }
    }
  });

  test("sortQuestionIdsByCategory deduplicates and orders TWK -> TIU -> TKP", () => {
    const map = new Map<string, { category: QuestionCategory }>([
      ["tkp-1", { category: "TKP" }],
      ["tiu-1", { category: "TIU" }],
      ["twk-1", { category: "TWK" }],
      ["twk-2", { category: "TWK" }],
    ]);

    expect(
      sortQuestionIdsByCategory(["tkp-1", "twk-1", "missing", "tiu-1", "twk-1", "twk-2"], map),
    ).toEqual(["twk-1", "twk-2", "tiu-1", "tkp-1"]);
  });

  test("autoPickSkdQuestions builds balanced 110-question SKD package prioritizing unused questions", () => {
    const difficulties: QuestionDifficulty[] = ["mudah", "sedang", "sulit"];
    const pool: PackageQuestionCandidate[] = [];
    let seq = 0;

    const addQuestions = (
      category: QuestionCategory,
      perSubtopic: number,
      otherPackageCount = 0,
    ) => {
      for (const subtopic of CPNS_SUBTOPICS[category]) {
        for (let i = 0; i < perSubtopic; i++) {
          seq++;
          pool.push({
            id: `${category}-${seq}`,
            category,
            subtopic,
            difficulty: difficulties[i % difficulties.length],
            otherPackageCount,
          });
        }
      }
    };

    // Full unused pool + extra used questions
    addQuestions("TWK", 6, 0); // 5 subtopics * 6 = 30 unused
    addQuestions("TWK", 4, 2); // +20 used
    addQuestions("TIU", 4, 0); // 10 subtopics * 4 = 40 unused
    addQuestions("TIU", 2, 1); // +20 used
    addQuestions("TKP", 8, 0); // 6 subtopics * 8 = 48 unused
    addQuestions("TKP", 2, 3); // +12 used

    const result = autoPickSkdQuestions({
      pool,
      avoidUsedInOtherPackages: true,
      difficultyPreference: "balanced",
    });

    expect(result.counts).toEqual({ TWK: 30, TIU: 35, TKP: 45 });
    expect(result.selectedIds.length).toBe(110);
    expect(Object.keys(result.shortfalls).length).toBe(0);
    expect(result.reusedCount).toBe(0);

    // Check ordering TWK -> TIU -> TKP
    const byId = new Map(pool.map((q) => [q.id, q]));
    const categoriesOrder = result.selectedIds.map((id) => byId.get(id)!.category);
    expect(categoriesOrder.slice(0, 30).every((c) => c === "TWK")).toBe(true);
    expect(categoriesOrder.slice(30, 65).every((c) => c === "TIU")).toBe(true);
    expect(categoriesOrder.slice(65, 110).every((c) => c === "TKP")).toBe(true);

    // Check balanced subtopic distribution for TWK (30 / 5 = 6 each)
    const twkSubtopicCounts = new Map<string, number>();
    for (const id of result.selectedIds.slice(0, 30)) {
      const sub = byId.get(id)!.subtopic;
      twkSubtopicCounts.set(sub, (twkSubtopicCounts.get(sub) ?? 0) + 1);
    }
    for (const sub of CPNS_SUBTOPICS.TWK) {
      expect(twkSubtopicCounts.get(sub)).toBe(6);
    }
  });

  test("autoPickSkdQuestions supports fill-missing, single-category regeneration, reuse fallback, and shortfalls", () => {
    const pool: PackageQuestionCandidate[] = [];

    for (let i = 1; i <= 10; i++) {
      pool.push({
        id: `twk-used-${i}`,
        category: "TWK",
        subtopic: CPNS_SUBTOPICS.TWK[i % CPNS_SUBTOPICS.TWK.length],
        difficulty: "sedang",
        otherPackageCount: 2,
      });
    }
    for (let i = 1; i <= 5; i++) {
      pool.push({
        id: `twk-fresh-${i}`,
        category: "TWK",
        subtopic: CPNS_SUBTOPICS.TWK[i % CPNS_SUBTOPICS.TWK.length],
        difficulty: "mudah",
        otherPackageCount: 0,
      });
    }
    for (let i = 1; i <= 35; i++) {
      pool.push({
        id: `tiu-${i}`,
        category: "TIU",
        subtopic: CPNS_SUBTOPICS.TIU[i % CPNS_SUBTOPICS.TIU.length],
        difficulty: "sedang",
        otherPackageCount: 0,
      });
    }
    for (let i = 1; i <= 45; i++) {
      pool.push({
        id: `tkp-${i}`,
        category: "TKP",
        subtopic: CPNS_SUBTOPICS.TKP[i % CPNS_SUBTOPICS.TKP.length],
        difficulty: "sulit",
        otherPackageCount: 0,
      });
    }

    // Preserves existing TWK pick and reports TWK shortfall (15 available vs 30 quota)
    const filled = autoPickSkdQuestions({
      pool,
      existingSelectedIds: ["twk-used-1"],
      avoidUsedInOtherPackages: true,
    });
    expect(filled.selectedIds).toContain("twk-used-1");
    expect(filled.counts).toEqual({ TWK: 15, TIU: 35, TKP: 45 });
    expect(filled.shortfalls).toEqual({ TWK: 15 });
    expect(filled.reusedCount).toBe(10); // falls back to used TWK questions

    // Single-category regeneration leaves TWK and TKP intact
    const initialTkp = filled.selectedIds.filter((id) => id.startsWith("tkp-"));
    const regenTiu = autoPickSkdQuestions({
      pool,
      existingSelectedIds: filled.selectedIds.filter((id) => !id.startsWith("tiu-")),
      categories: ["TIU"],
      avoidUsedInOtherPackages: true,
    });
    expect(regenTiu.counts).toEqual({ TWK: 15, TIU: 35, TKP: 45 });
    expect(regenTiu.selectedIds.filter((id) => id.startsWith("tkp-"))).toEqual(initialTkp);
    expect(regenTiu.shortfalls).toEqual({});
  });

  test("validatePackageComposition differentiates tryout_skd and practice modes", () => {
    const exactSkd = { TWK: 30, TIU: 35, TKP: 45 };
    const incomplete = { TWK: 20, TIU: 35, TKP: 45 };
    const singleCategory = { TWK: 0, TIU: 10, TKP: 0 };
    const aboveSkd = { TWK: 40, TIU: 50, TKP: 60 };
    const empty = { TWK: 0, TIU: 0, TKP: 0 };

    // tryout_skd delegates strictly to validateSkdPackageComposition
    expect(validatePackageComposition(exactSkd, "published", "tryout_skd").valid).toBe(true);
    expect(validatePackageComposition(incomplete, "published", "tryout_skd").valid).toBe(false);
    expect(validatePackageComposition(incomplete, "draft", "tryout_skd").valid).toBe(true);
    expect(validatePackageComposition(incomplete, "archived", "tryout_skd").valid).toBe(true);
    expect(validatePackageComposition(aboveSkd, "draft", "tryout_skd").valid).toBe(false);

    // practice allows any mix/count, requiring >= 1 only when published
    expect(validatePackageComposition(empty, "draft", "practice").valid).toBe(true);
    expect(validatePackageComposition(empty, "archived", "practice").valid).toBe(true);
    const emptyPublished = validatePackageComposition(empty, "published", "practice");
    expect(emptyPublished.valid).toBe(false);
    if (!emptyPublished.valid) {
      expect(emptyPublished.message.length).toBeGreaterThan(0);
    }

    for (const status of ["draft", "published", "archived"] as const) {
      expect(validatePackageComposition(singleCategory, status, "practice").valid).toBe(true);
      expect(validatePackageComposition(aboveSkd, status, "practice").valid).toBe(true);
      expect(validatePackageComposition({ TWK: 4, TIU: 4, TKP: 4 }, status, "practice").valid).toBe(true);
    }

    expect(PRACTICE_DEFAULTS).toEqual({
      durationMinutes: 30,
      twkPassingGrade: 0,
      tiuPassingGrade: 0,
      tkpPassingGrade: 0,
      enableAntiCheat: false,
      enforceHardCutoff: false,
      defaultQuotas: { TWK: 10, TIU: 10, TKP: 10 },
    });
  });

  test("autoPickSkdQuestions supports custom quotas without truncating non-target categories", () => {
    const pool: PackageQuestionCandidate[] = [];
    for (let i = 1; i <= 35; i++) {
      pool.push({
        id: `twk-${i}`,
        category: "TWK",
        subtopic: CPNS_SUBTOPICS.TWK[i % CPNS_SUBTOPICS.TWK.length],
        difficulty: "sedang",
      });
    }
    for (let i = 1; i <= 12; i++) {
      pool.push({
        id: `tiu-${i}`,
        category: "TIU",
        subtopic: CPNS_SUBTOPICS.TIU[i % CPNS_SUBTOPICS.TIU.length],
        difficulty: "sedang",
      });
    }
    for (let i = 1; i <= 10; i++) {
      pool.push({
        id: `tkp-${i}`,
        category: "TKP",
        subtopic: CPNS_SUBTOPICS.TKP[i % CPNS_SUBTOPICS.TKP.length],
        difficulty: "sedang",
      });
    }

    // Custom quotas across all categories (including 0 quota for TWK)
    const customMix = autoPickSkdQuestions({
      pool,
      quotas: { TWK: 0, TIU: 10, TKP: 5 },
    });
    expect(customMix.counts).toEqual({ TWK: 0, TIU: 10, TKP: 5 });
    expect(customMix.shortfalls).toEqual({});

    // Regenerating TIU with custom quota must NOT truncate non-target TWK (35 > 30 SKD limit and > 5 custom quota)
    const allTwkIds = pool.filter((q) => q.category === "TWK").map((q) => q.id);
    const allTiuIds = pool.filter((q) => q.category === "TIU").map((q) => q.id);
    const tiuOnly = autoPickSkdQuestions({
      pool,
      existingSelectedIds: [...allTwkIds, ...allTiuIds],
      categories: ["TIU"],
      quotas: { TWK: 5, TIU: 5 },
    });
    expect(tiuOnly.counts).toEqual({ TWK: 35, TIU: 5, TKP: 0 });
    expect(tiuOnly.selectedIds.filter((id) => id.startsWith("twk-"))).toEqual(allTwkIds);
    expect(tiuOnly.shortfalls).toEqual({});

    // Shortfall is calculated against custom quota
    const shortfall = autoPickSkdQuestions({
      pool,
      categories: ["TIU"],
      quotas: { TIU: 15 },
    });
    expect(shortfall.counts).toEqual({ TWK: 0, TIU: 12, TKP: 0 });
    expect(shortfall.shortfalls).toEqual({ TIU: 3 });
  });
});
