import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  attemptAnswers,
  examAttempts,
  examPackages,
  packageQuestions,
  questions,
  users,
  type AntiCheatEvent,
  type AttemptQuestionSlot,
  type QuestionOption,
} from "~/db/schema";
import {
  CPNS_DEFAULTS,
  OPTION_KEYS,
  compareLeaderboardEntries,
  computeAttemptEndsAt,
  evaluatePassingGrade,
  isWithinGracePeriod,
  shuffleArray,
  type ExamMode,
  type OptionKey,
  type QuestionCategory,
  type QuestionDifficulty,
} from "./cpns-rules";

export type ExamActionError = {
  ok: false;
  code: string;
  message: string;
};

const CATEGORY_ORDER: Record<QuestionCategory, number> = {
  TWK: 0,
  TIU: 1,
  TKP: 2,
};

export async function startTryoutAttempt(params: {
  userId: string;
  packageSlug: string;
}): Promise<{ ok: true; attemptId: string } | ExamActionError> {
  const pkg = await db.query.examPackages.findFirst({
    where: { slug: params.packageSlug },
  });

  if (!pkg || pkg.status !== "published" || pkg.mode !== "tryout_skd") {
    return {
      ok: false,
      code: "PACKAGE_NOT_FOUND",
      message: "Paket tryout tidak ditemukan atau belum dipublikasikan.",
    };
  }

  // Cek apakah sudah pernah mengerjakan (Tryout SKD 1x per periode)
  const existing = await db.query.examAttempts.findFirst({
    where: {
      userId: params.userId,
      packageId: pkg.id,
      mode: "tryout_skd",
    },
  });

  if (existing) {
    if (existing.status === "in_progress") {
      return { ok: true, attemptId: existing.id };
    }
    return {
      ok: false,
      code: "ALREADY_ATTEMPTED",
      message:
        "Anda sudah menyelesaikan paket tryout ini. Sesuai aturan, Tryout SKD ber-leaderboard hanya dapat dikerjakan 1 kali per periode.",
    };
  }

  const now = new Date();
  if (pkg.availableFrom && now.getTime() < pkg.availableFrom.getTime()) {
    return {
      ok: false,
      code: "NOT_STARTED_YET",
      message: "Periode tryout ini belum dibuka.",
    };
  }
  if (pkg.availableUntil && now.getTime() >= pkg.availableUntil.getTime()) {
    return {
      ok: false,
      code: "PERIOD_ENDED",
      message: "Periode tryout ini sudah berakhir.",
    };
  }

  const links = await db
    .select({
      questionId: packageQuestions.questionId,
      position: packageQuestions.position,
      category: questions.category,
    })
    .from(packageQuestions)
    .innerJoin(questions, eq(questions.id, packageQuestions.questionId))
    .where(and(eq(packageQuestions.packageId, pkg.id), eq(questions.isActive, true)))
    .orderBy(asc(packageQuestions.position));

  if (links.length === 0) {
    return {
      ok: false,
      code: "EMPTY_PACKAGE",
      message: "Paket ini belum memiliki soal aktif.",
    };
  }

  // Kelompokkan standar CAT: TWK -> TIU -> TKP, acak internal bila diaktifkan
  const grouped = new Map<QuestionCategory, typeof links>();
  for (const cat of ["TWK", "TIU", "TKP"] as QuestionCategory[]) {
    const items = links.filter((l) => l.category === cat);
    grouped.set(cat, pkg.shuffleQuestions ? shuffleArray(items) : items);
  }

  const ordered = (["TWK", "TIU", "TKP"] as QuestionCategory[]).flatMap(
    (cat) => grouped.get(cat) ?? [],
  );

  const snapshot: AttemptQuestionSlot[] = ordered.map((item, idx) => ({
    questionId: item.questionId,
    order: idx + 1,
    optionOrder: pkg.shuffleOptions ? shuffleArray(OPTION_KEYS) : [...OPTION_KEYS],
  }));

  const { endsAt, cutoffTruncated } = computeAttemptEndsAt({
    startedAt: now,
    durationMinutes: pkg.durationMinutes,
    availableUntil: pkg.availableUntil,
    enforceHardCutoff: pkg.enforceHardCutoff,
  });

  try {
    const [created] = await db
      .insert(examAttempts)
      .values({
        userId: params.userId,
        packageId: pkg.id,
        mode: "tryout_skd",
        title: pkg.title,
        status: "in_progress",
        startedAt: now,
        endsAt,
        cutoffTruncated,
        twkPassingGrade: pkg.twkPassingGrade,
        tiuPassingGrade: pkg.tiuPassingGrade,
        tkpPassingGrade: pkg.tkpPassingGrade,
        enableAntiCheat: pkg.enableAntiCheat,
        maxTabSwitches: pkg.maxTabSwitches,
        questionSnapshot: snapshot,
      })
      .returning({ id: examAttempts.id });

    return { ok: true, attemptId: created.id };
  } catch (err) {
    // Handle unique index race condition (double click start)
    const fallback = await db.query.examAttempts.findFirst({
      where: {
        userId: params.userId,
        packageId: pkg.id,
        mode: "tryout_skd",
      },
    });
    if (fallback?.status === "in_progress") {
      return { ok: true, attemptId: fallback.id };
    }
    console.error("startTryoutAttempt error:", err);
    return {
      ok: false,
      code: "START_FAILED",
      message: "Tidak dapat memulai sesi ujian. Silakan coba lagi.",
    };
  }
}

export async function startPracticePackageAttempt(params: {
  userId: string;
  packageSlug: string;
}): Promise<{ ok: true; attemptId: string } | ExamActionError> {
  const pkg = await db.query.examPackages.findFirst({
    where: { slug: params.packageSlug },
  });

  if (!pkg || pkg.status !== "published" || pkg.mode !== "practice") {
    return {
      ok: false,
      code: "PACKAGE_NOT_FOUND",
      message: "Paket latihan tidak ditemukan atau belum dipublikasikan.",
    };
  }

  const now = new Date();
  const nowMs = now.getTime();

  const inProgressRows = await db
    .select({ id: examAttempts.id, endsAt: examAttempts.endsAt })
    .from(examAttempts)
    .where(
      and(
        eq(examAttempts.userId, params.userId),
        eq(examAttempts.packageId, pkg.id),
        eq(examAttempts.mode, "practice"),
        eq(examAttempts.status, "in_progress"),
      ),
    )
    .orderBy(desc(examAttempts.createdAt));

  for (const existing of inProgressRows) {
    if (existing.endsAt.getTime() > nowMs) {
      return { ok: true, attemptId: existing.id };
    }
    await finalizeAttempt(existing.id, "expired");
  }

  if (pkg.availableFrom && nowMs < pkg.availableFrom.getTime()) {
    return {
      ok: false,
      code: "NOT_STARTED_YET",
      message: "Periode paket latihan ini belum dibuka.",
    };
  }
  if (pkg.availableUntil && nowMs >= pkg.availableUntil.getTime()) {
    return {
      ok: false,
      code: "PERIOD_ENDED",
      message: "Periode paket latihan ini sudah berakhir.",
    };
  }

  const links = await db
    .select({
      questionId: packageQuestions.questionId,
      position: packageQuestions.position,
      category: questions.category,
    })
    .from(packageQuestions)
    .innerJoin(questions, eq(questions.id, packageQuestions.questionId))
    .where(and(eq(packageQuestions.packageId, pkg.id), eq(questions.isActive, true)))
    .orderBy(asc(packageQuestions.position));

  if (links.length === 0) {
    return {
      ok: false,
      code: "EMPTY_PACKAGE",
      message: "Paket latihan ini belum memiliki soal aktif.",
    };
  }

  // Kelompokkan urutan TWK -> TIU -> TKP, acak internal bila diaktifkan
  const grouped = new Map<QuestionCategory, typeof links>();
  for (const cat of ["TWK", "TIU", "TKP"] as QuestionCategory[]) {
    const items = links.filter((l) => l.category === cat);
    grouped.set(cat, pkg.shuffleQuestions ? shuffleArray(items) : items);
  }

  const ordered = (["TWK", "TIU", "TKP"] as QuestionCategory[]).flatMap(
    (cat) => grouped.get(cat) ?? [],
  );

  const snapshot: AttemptQuestionSlot[] = ordered.map((item, idx) => ({
    questionId: item.questionId,
    order: idx + 1,
    optionOrder: pkg.shuffleOptions ? shuffleArray(OPTION_KEYS) : [...OPTION_KEYS],
  }));

  const { endsAt, cutoffTruncated } = computeAttemptEndsAt({
    startedAt: now,
    durationMinutes: pkg.durationMinutes,
    availableUntil: pkg.availableUntil,
    enforceHardCutoff: pkg.enforceHardCutoff,
  });

  try {
    const [created] = await db
      .insert(examAttempts)
      .values({
        userId: params.userId,
        packageId: pkg.id,
        mode: "practice",
        title: pkg.title,
        status: "in_progress",
        startedAt: now,
        endsAt,
        cutoffTruncated,
        twkPassingGrade: pkg.twkPassingGrade,
        tiuPassingGrade: pkg.tiuPassingGrade,
        tkpPassingGrade: pkg.tkpPassingGrade,
        enableAntiCheat: pkg.enableAntiCheat,
        maxTabSwitches: pkg.maxTabSwitches,
        questionSnapshot: snapshot,
      })
      .returning({ id: examAttempts.id });

    return { ok: true, attemptId: created.id };
  } catch (err) {
    console.error("startPracticePackageAttempt error:", err);
    return {
      ok: false,
      code: "START_FAILED",
      message: "Tidak dapat memulai sesi latihan. Silakan coba lagi.",
    };
  }
}

export async function startPracticeAttempt(params: {
  userId: string;
  category: QuestionCategory | "ALL";
  subtopic?: string | null;
  difficulty?: QuestionDifficulty | "ALL";
  count: number;
  durationMinutes: number;
}): Promise<{ ok: true; attemptId: string } | ExamActionError> {
  const safeCount = Math.min(50, Math.max(5, Math.floor(params.count)));
  const safeDuration = Math.min(120, Math.max(5, Math.floor(params.durationMinutes)));

  const conditions = [eq(questions.isActive, true)];
  if (params.category !== "ALL") {
    conditions.push(eq(questions.category, params.category));
  }
  if (params.subtopic && params.subtopic !== "ALL") {
    conditions.push(eq(questions.subtopic, params.subtopic));
  }
  if (params.difficulty && params.difficulty !== "ALL") {
    conditions.push(eq(questions.difficulty, params.difficulty));
  }

  const pool = await db
    .select({
      id: questions.id,
      category: questions.category,
    })
    .from(questions)
    .where(and(...conditions));

  if (pool.length === 0) {
    return {
      ok: false,
      code: "NO_QUESTIONS",
      message: "Belum ada soal aktif yang sesuai filter latihan tersebut.",
    };
  }

  // Prioritaskan soal yang belum pernah dijawab user
  const answeredRows = await db
    .select({ questionId: attemptAnswers.questionId })
    .from(attemptAnswers)
    .innerJoin(examAttempts, eq(examAttempts.id, attemptAnswers.attemptId))
    .where(eq(examAttempts.userId, params.userId));

  const seenSet = new Set(answeredRows.map((r) => r.questionId));
  const unseen = shuffleArray(pool.filter((q) => !seenSet.has(q.id)));
  const seen = shuffleArray(pool.filter((q) => seenSet.has(q.id)));
  const picked = [...unseen, ...seen].slice(0, safeCount);

  picked.sort((a, b) => CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category]);

  const snapshot: AttemptQuestionSlot[] = picked.map((q, idx) => ({
    questionId: q.id,
    order: idx + 1,
    optionOrder: shuffleArray(OPTION_KEYS),
  }));

  const now = new Date();
  const { endsAt } = computeAttemptEndsAt({
    startedAt: now,
    durationMinutes: safeDuration,
  });

  const labelCat = params.category === "ALL" ? "Campuran SKD" : params.category;
  const labelSub = params.subtopic && params.subtopic !== "ALL" ? ` · ${params.subtopic}` : "";
  const title = `Latihan ${labelCat}${labelSub} (${picked.length} Soal)`;

  const [created] = await db
    .insert(examAttempts)
    .values({
      userId: params.userId,
      packageId: null,
      mode: "practice",
      title,
      status: "in_progress",
      startedAt: now,
      endsAt,
      cutoffTruncated: false,
      twkPassingGrade: 0,
      tiuPassingGrade: 0,
      tkpPassingGrade: 0,
      enableAntiCheat: false,
      maxTabSwitches: CPNS_DEFAULTS.defaultMaxTabSwitches,
      questionSnapshot: snapshot,
    })
    .returning({ id: examAttempts.id });

  return { ok: true, attemptId: created.id };
}

export async function finalizeAttempt(
  attemptId: string,
  reason: "submitted" | "expired" = "submitted",
): Promise<{ ok: true; status: "submitted" | "expired" } | ExamActionError> {
  return db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(examAttempts)
      .where(eq(examAttempts.id, attemptId))
      .for("update");

    if (!attempt) {
      return { ok: false, code: "NOT_FOUND", message: "Sesi ujian tidak ditemukan." };
    }
    if (attempt.status !== "in_progress") {
      return { ok: true, status: attempt.status };
    }

    const questionIds = attempt.questionSnapshot.map((s) => s.questionId);
    const questionRows =
      questionIds.length > 0
        ? await tx
            .select({
              id: questions.id,
              category: questions.category,
              options: questions.options,
            })
            .from(questions)
            .where(inArray(questions.id, questionIds))
        : [];

    const qMap = new Map(questionRows.map((q) => [q.id, q]));

    const answerRows = await tx
      .select()
      .from(attemptAnswers)
      .where(eq(attemptAnswers.attemptId, attemptId));

    const aMap = new Map(answerRows.map((a) => [a.questionId, a]));

    let twkRaw = 0;
    let tiuRaw = 0;
    let tkpRaw = 0;

    for (const slot of attempt.questionSnapshot) {
      const q = qMap.get(slot.questionId);
      const ans = aMap.get(slot.questionId);
      if (!q || !ans?.selectedOptionKey) continue;

      const opt = q.options.find((o) => o.key === ans.selectedOptionKey);
      const earned = opt ? opt.score : 0;

      if (q.category === "TWK") twkRaw += earned;
      else if (q.category === "TIU") tiuRaw += earned;
      else tkpRaw += earned;

      await tx
        .update(attemptAnswers)
        .set({ earnedScore: earned })
        .where(
          and(
            eq(attemptAnswers.attemptId, attemptId),
            eq(attemptAnswers.questionId, slot.questionId),
          ),
        );
    }

    const evaluation = evaluatePassingGrade(
      { twkScore: twkRaw, tiuScore: tiuRaw, tkpScore: tkpRaw },
      {
        twkPassingGrade: attempt.twkPassingGrade,
        tiuPassingGrade: attempt.tiuPassingGrade,
        tkpPassingGrade: attempt.tkpPassingGrade,
      },
    );

    const now = new Date();
    const submittedAt = now.getTime() > attempt.endsAt.getTime() ? attempt.endsAt : now;

    await tx
      .update(examAttempts)
      .set({
        status: reason,
        submittedAt,
        twkScore: evaluation.twkScore,
        tiuScore: evaluation.tiuScore,
        tkpScore: evaluation.tkpScore,
        totalScore: evaluation.totalScore,
        passedAll: evaluation.passedAll,
      })
      .where(eq(examAttempts.id, attemptId));

    return { ok: true, status: reason };
  });
}

export async function saveAttemptAnswer(params: {
  attemptId: string;
  userId: string;
  questionId: string;
  selectedOptionKey?: OptionKey | null;
  isDoubtful?: boolean;
}): Promise<{ ok: true; savedAt: string; autoExpired?: false } | { ok: false; expired?: true; message: string }> {
  const attempt = await db.query.examAttempts.findFirst({
    where: {
      id: params.attemptId,
      userId: params.userId,
    },
  });

  if (!attempt) {
    return { ok: false, message: "Sesi ujian tidak ditemukan." };
  }

  if (attempt.status !== "in_progress") {
    return { ok: false, expired: true, message: "Ujian sudah selesai dan dikunci." };
  }

  const nowMs = Date.now();
  if (!isWithinGracePeriod(nowMs, attempt.endsAt.getTime())) {
    await finalizeAttempt(attempt.id, "expired");
    return {
      ok: false,
      expired: true,
      message: "Waktu ujian telah habis. Jawaban otomatis dikumpulkan.",
    };
  }

  const validSlot = attempt.questionSnapshot.some((s) => s.questionId === params.questionId);
  if (!validSlot) {
    return { ok: false, message: "Soal tidak valid untuk sesi ini." };
  }

  const [existing] = await db
    .select()
    .from(attemptAnswers)
    .where(
      and(
        eq(attemptAnswers.attemptId, params.attemptId),
        eq(attemptAnswers.questionId, params.questionId),
      ),
    );

  const nextSelected =
    params.selectedOptionKey === undefined
      ? existing?.selectedOptionKey ?? null
      : params.selectedOptionKey;
  const nextDoubtful =
    params.isDoubtful === undefined
      ? existing?.isDoubtful ?? false
      : params.isDoubtful;

  await db
    .insert(attemptAnswers)
    .values({
      attemptId: params.attemptId,
      questionId: params.questionId,
      selectedOptionKey: nextSelected,
      isDoubtful: nextDoubtful,
    })
    .onConflictDoUpdate({
      target: [attemptAnswers.attemptId, attemptAnswers.questionId],
      set: {
        selectedOptionKey: nextSelected,
        isDoubtful: nextDoubtful,
        updatedAt: new Date(),
      },
    });

  return { ok: true, savedAt: new Date().toISOString() };
}

export async function logAntiCheatEvent(params: {
  attemptId: string;
  userId: string;
  type: AntiCheatEvent["type"];
}): Promise<{ ok: true; tabSwitchCount: number; flaggedCheat: boolean } | { ok: false }> {
  const attempt = await db.query.examAttempts.findFirst({
    where: {
      id: params.attemptId,
      userId: params.userId,
    },
  });

  if (!attempt || attempt.status !== "in_progress" || !attempt.enableAntiCheat) {
    return { ok: false };
  }

  const event: AntiCheatEvent = { type: params.type, at: new Date().toISOString() };
  const isSwitchEvent = params.type === "visibility_hidden" || params.type === "window_blur";
  const nextCount = attempt.tabSwitchCount + (isSwitchEvent ? 1 : 0);
  // Kebijakan non-destruktif: melebihi maxTabSwitches (> 5) cukup diberi penanda, ujian tetap berjalan normal
  const nextFlagged = nextCount > attempt.maxTabSwitches;
  const nextEvents = [...(attempt.antiCheatEvents ?? []).slice(-99), event];

  await db
    .update(examAttempts)
    .set({
      tabSwitchCount: nextCount,
      flaggedCheat: nextFlagged,
      antiCheatEvents: nextEvents,
    })
    .where(eq(examAttempts.id, attempt.id));

  return { ok: true, tabSwitchCount: nextCount, flaggedCheat: nextFlagged };
}

export type PublicExamQuestion = {
  id: string;
  order: number;
  category: QuestionCategory;
  subtopic: string;
  stem: string;
  stemSvg: string | null;
  stemImageUrl: string | null;
  // Sengaja TANPA score dan TANPA explanation selama ujian berlangsung!
  options: Array<{
    displayKey: OptionKey;
    originalKey: OptionKey;
    text: string;
    svg: string | null;
    imageUrl: string | null;
  }>;
};

export async function loadActiveExamPayload(attemptId: string, userId: string) {
  let attempt = await db.query.examAttempts.findFirst({
    where: { id: attemptId, userId },
  });

  if (!attempt) return null;

  // Auto-finalize bila waktu sudah lewat saat peserta membuka/refresh halaman
  if (attempt.status === "in_progress" && Date.now() > attempt.endsAt.getTime()) {
    await finalizeAttempt(attempt.id, "expired");
    attempt = await db.query.examAttempts.findFirst({
      where: { id: attemptId, userId },
    });
    if (!attempt) return null;
  }

  if (attempt.status !== "in_progress") {
    return { kind: "finished" as const, attempt };
  }

  const questionIds = attempt.questionSnapshot.map((s) => s.questionId);
  const qRows =
    questionIds.length > 0
      ? await db
          .select({
            id: questions.id,
            category: questions.category,
            subtopic: questions.subtopic,
            stem: questions.stem,
            stemSvg: questions.stemSvg,
            stemImageUrl: questions.stemImageUrl,
            options: questions.options,
          })
          .from(questions)
          .where(inArray(questions.id, questionIds))
      : [];
  const qMap = new Map(qRows.map((q) => [q.id, q]));

  const publicQuestions: PublicExamQuestion[] = attempt.questionSnapshot
    .sort((a, b) => a.order - b.order)
    .map((slot) => {
      const q = qMap.get(slot.questionId);
      if (!q) return null;
      const optMap = new Map<OptionKey, QuestionOption>(q.options.map((o) => [o.key, o]));
      const mappedOpts = slot.optionOrder
        .map((origKey, i) => {
          const opt = optMap.get(origKey);
          if (!opt) return null;
          return {
            displayKey: OPTION_KEYS[i] ?? origKey,
            originalKey: origKey,
            text: opt.text,
            svg: opt.svg ?? null,
            imageUrl: opt.imageUrl ?? null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return {
        id: q.id,
        order: slot.order,
        category: q.category,
        subtopic: q.subtopic,
        stem: q.stem,
        stemSvg: q.stemSvg,
        stemImageUrl: q.stemImageUrl,
        options: mappedOpts,
      };
    })
    .filter((x): x is PublicExamQuestion => x !== null);

  const answersRows = await db
    .select({
      questionId: attemptAnswers.questionId,
      selectedOptionKey: attemptAnswers.selectedOptionKey,
      isDoubtful: attemptAnswers.isDoubtful,
    })
    .from(attemptAnswers)
    .where(eq(attemptAnswers.attemptId, attemptId));

  const savedAnswers: Record<
    string,
    { selectedOptionKey: OptionKey | null; isDoubtful: boolean }
  > = {};
  for (const row of answersRows) {
    savedAnswers[row.questionId] = {
      selectedOptionKey: row.selectedOptionKey,
      isDoubtful: row.isDoubtful,
    };
  }

  return {
    kind: "active" as const,
    serverNow: Date.now(),
    attempt: {
      id: attempt.id,
      title: attempt.title,
      mode: attempt.mode,
      packageId: attempt.packageId,
      startedAt: attempt.startedAt.toISOString(),
      endsAt: attempt.endsAt.toISOString(),
      cutoffTruncated: attempt.cutoffTruncated,
      enableAntiCheat: attempt.enableAntiCheat,
      maxTabSwitches: attempt.maxTabSwitches,
      tabSwitchCount: attempt.tabSwitchCount,
      flaggedCheat: attempt.flaggedCheat,
      twkPassingGrade: attempt.twkPassingGrade,
      tiuPassingGrade: attempt.tiuPassingGrade,
      tkpPassingGrade: attempt.tkpPassingGrade,
    },
    questions: publicQuestions,
    savedAnswers,
  };
}

export async function getPackageAttemptsForMonitoring(
  packageId: string,
  mode: ExamMode,
) {
  const rows = await db
    .select({
      attemptId: examAttempts.id,
      userId: examAttempts.userId,
      userName: users.name,
      userAvatar: users.avatarUrl,
      twkScore: examAttempts.twkScore,
      tiuScore: examAttempts.tiuScore,
      tkpScore: examAttempts.tkpScore,
      totalScore: examAttempts.totalScore,
      passedAll: examAttempts.passedAll,
      startedAt: examAttempts.startedAt,
      submittedAt: examAttempts.submittedAt,
      tabSwitchCount: examAttempts.tabSwitchCount,
      flaggedCheat: examAttempts.flaggedCheat,
      status: examAttempts.status,
    })
    .from(examAttempts)
    .innerJoin(users, eq(users.id, examAttempts.userId))
    .where(
      and(
        eq(examAttempts.packageId, packageId),
        eq(examAttempts.mode, mode),
        sql`${examAttempts.status} IN ('submitted', 'expired')`,
      ),
    );

  if (mode === "tryout_skd") {
    rows.sort(compareLeaderboardEntries);
  } else {
    rows.sort((a, b) => {
      const ta = a.submittedAt ? a.submittedAt.getTime() : 0;
      const tb = b.submittedAt ? b.submittedAt.getTime() : 0;
      return tb - ta;
    });
  }

  return rows.map((row, index) => {
    const durationSeconds =
      row.submittedAt && row.startedAt
        ? Math.max(0, Math.round((row.submittedAt.getTime() - row.startedAt.getTime()) / 1000))
        : 0;
    return {
      ...row,
      rank: index + 1,
      durationSeconds,
    };
  });
}

export async function getLeaderboardForPackage(packageId: string) {
  return getPackageAttemptsForMonitoring(packageId, "tryout_skd");
}
