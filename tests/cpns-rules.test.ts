import { describe, expect, test } from "bun:test";
import {
  canRevealExplanation,
  compareLeaderboardEntries,
  computeAttemptEndsAt,
  evaluatePassingGrade,
  isWithinGracePeriod,
  validateOptionScores,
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
});
