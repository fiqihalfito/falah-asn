export type OptionKey = "A" | "B" | "C" | "D" | "E";
export type QuestionCategory = "TWK" | "TIU" | "TKP";
export type QuestionDifficulty = "mudah" | "sedang" | "sulit";
export type ExamMode = "tryout_skd" | "practice";
export type PackageStatus = "draft" | "published" | "archived";
export type AttemptStatus = "in_progress" | "submitted" | "expired";
export type RevealPolicy = "after_submit" | "after_period_end";

export const OPTION_KEYS: readonly OptionKey[] = ["A", "B", "C", "D", "E"] as const;
export const QUESTION_CATEGORIES: readonly QuestionCategory[] = ["TWK", "TIU", "TKP"] as const;

export const CPNS_DEFAULTS = {
  totalQuestions: 110,
  durationMinutes: 100,
  twkCount: 30,
  tiuCount: 35,
  tkpCount: 45,
  twkPassingGrade: 65,
  tiuPassingGrade: 80,
  tkpPassingGrade: 166,
  twkMaxScore: 150,
  tiuMaxScore: 175,
  tkpMaxScore: 225,
  totalMaxScore: 550,
  defaultMaxTabSwitches: 5,
  answerGraceMs: 3000,
} as const;

export const SKD_QUOTAS: Record<QuestionCategory, number> = {
  TWK: CPNS_DEFAULTS.twkCount,
  TIU: CPNS_DEFAULTS.tiuCount,
  TKP: CPNS_DEFAULTS.tkpCount,
};

export const PRACTICE_DEFAULTS = {
  durationMinutes: 30,
  twkPassingGrade: 0,
  tiuPassingGrade: 0,
  tkpPassingGrade: 0,
  enableAntiCheat: false,
  enforceHardCutoff: false,
  defaultQuotas: { TWK: 10, TIU: 10, TKP: 10 } as Record<QuestionCategory, number>,
} as const;

export type DifficultyPreference = "balanced" | QuestionDifficulty;

export interface PackageQuestionCandidate {
  id: string;
  category: QuestionCategory;
  subtopic: string;
  difficulty: QuestionDifficulty;
  otherPackageCount?: number;
}

export interface AutoPickSkdOptions {
  pool: readonly PackageQuestionCandidate[];
  existingSelectedIds?: Iterable<string>;
  categories?: readonly QuestionCategory[];
  avoidUsedInOtherPackages?: boolean;
  difficultyPreference?: DifficultyPreference;
  quotas?: Partial<Record<QuestionCategory, number>>;
}

export interface AutoPickSkdResult {
  selectedIds: string[];
  counts: Record<QuestionCategory, number>;
  shortfalls: Partial<Record<QuestionCategory, number>>;
  reusedCount: number;
}

export function validateSkdPackageComposition(
  counts: Record<QuestionCategory, number>,
  status: PackageStatus,
): { valid: true } | { valid: false; message: string } {
  const overLimits = QUESTION_CATEGORIES.filter((cat) => counts[cat] > SKD_QUOTAS[cat]);
  if (overLimits.length > 0) {
    const details = overLimits
      .map((cat) => `${cat} ${counts[cat]}/${SKD_QUOTAS[cat]}`)
      .join(", ");
    return {
      valid: false,
      message: `Jumlah soal melebihi standar SKD CPNS: ${details}. Kurangi soal agar tidak melewati batas.`,
    };
  }

  if (status === "published") {
    const underLimits = QUESTION_CATEGORIES.filter((cat) => counts[cat] < SKD_QUOTAS[cat]);
    if (underLimits.length > 0) {
      const details = underLimits
        .map((cat) => `${cat} ${counts[cat]}/${SKD_QUOTAS[cat]}`)
        .join(", ");
      return {
        valid: false,
        message: `Paket berstatus Published wajib memenuhi standar SKD (${CPNS_DEFAULTS.totalQuestions} soal: TWK ${SKD_QUOTAS.TWK}, TIU ${SKD_QUOTAS.TIU}, TKP ${SKD_QUOTAS.TKP}). Saat ini kurang: ${details}.`,
      };
    }
  }

  return { valid: true };
}

export function validatePackageComposition(
  counts: Record<QuestionCategory, number>,
  status: PackageStatus,
  mode: ExamMode,
): { valid: true } | { valid: false; message: string } {
  if (mode === "tryout_skd") {
    return validateSkdPackageComposition(counts, status);
  }

  const total = counts.TWK + counts.TIU + counts.TKP;
  if (status === "published" && total < 1) {
    return {
      valid: false,
      message: "Paket latihan berstatus Published wajib memiliki minimal 1 soal.",
    };
  }

  return { valid: true };
}

export function sortQuestionIdsByCategory(
  ids: Iterable<string>,
  questionById: ReadonlyMap<string, Pick<PackageQuestionCandidate, "category">>,
): string[] {
  const buckets: Record<QuestionCategory, string[]> = {
    TWK: [],
    TIU: [],
    TKP: [],
  };
  const seen = new Set<string>();

  for (const id of ids) {
    if (seen.has(id)) continue;
    const item = questionById.get(id);
    if (!item) continue;
    seen.add(id);
    buckets[item.category].push(id);
  }

  return [...buckets.TWK, ...buckets.TIU, ...buckets.TKP];
}

export function autoPickSkdQuestions(options: AutoPickSkdOptions): AutoPickSkdResult {
  const {
    pool,
    existingSelectedIds = [],
    categories = QUESTION_CATEGORIES,
    avoidUsedInOtherPackages = true,
    difficultyPreference = "balanced",
    quotas,
  } = options;

  const effectiveQuotas: Record<QuestionCategory, number> = {
    TWK:
      quotas?.TWK !== undefined && Number.isFinite(quotas.TWK)
        ? Math.max(0, Math.floor(quotas.TWK))
        : SKD_QUOTAS.TWK,
    TIU:
      quotas?.TIU !== undefined && Number.isFinite(quotas.TIU)
        ? Math.max(0, Math.floor(quotas.TIU))
        : SKD_QUOTAS.TIU,
    TKP:
      quotas?.TKP !== undefined && Number.isFinite(quotas.TKP)
        ? Math.max(0, Math.floor(quotas.TKP))
        : SKD_QUOTAS.TKP,
  };

  const targetCategories = new Set<QuestionCategory>(categories);
  const questionById = new Map<string, PackageQuestionCandidate>();
  for (const q of pool) {
    questionById.set(q.id, q);
  }

  const keptByCategory: Record<QuestionCategory, string[]> = {
    TWK: [],
    TIU: [],
    TKP: [],
  };
  const seenExisting = new Set<string>();

  for (const id of existingSelectedIds) {
    if (seenExisting.has(id)) continue;
    const item = questionById.get(id);
    if (!item) continue;
    seenExisting.add(id);
    const isTarget = targetCategories.has(item.category);
    if (!isTarget || keptByCategory[item.category].length < effectiveQuotas[item.category]) {
      keptByCategory[item.category].push(id);
    }
  }

  const shortfalls: Partial<Record<QuestionCategory, number>> = {};

  for (const cat of QUESTION_CATEGORIES) {
    if (!targetCategories.has(cat)) continue;

    const targetQuota = effectiveQuotas[cat];
    const keptIds = keptByCategory[cat];
    const keptSet = new Set(keptIds);
    const needed = Math.max(0, targetQuota - keptIds.length);

    if (needed > 0) {
      const remaining = shuffleArray(
        pool.filter((q) => q.category === cat && !keptSet.has(q.id)),
      );

      const subtopicBuckets = new Map<string, PackageQuestionCandidate[]>();
      for (const q of remaining) {
        const list = subtopicBuckets.get(q.subtopic);
        if (list) list.push(q);
        else subtopicBuckets.set(q.subtopic, [q]);
      }

      for (const bucket of subtopicBuckets.values()) {
        bucket.sort((a, b) => {
          if (avoidUsedInOtherPackages) {
            const countDiff = (a.otherPackageCount ?? 0) - (b.otherPackageCount ?? 0);
            if (countDiff !== 0) return countDiff;
          }
          if (difficultyPreference !== "balanced") {
            const aMatch = a.difficulty === difficultyPreference ? 0 : 1;
            const bMatch = b.difficulty === difficultyPreference ? 0 : 1;
            if (aMatch !== bMatch) return aMatch - bMatch;
          }
          return 0;
        });
      }

      const subtopicKeys = shuffleArray(Array.from(subtopicBuckets.keys()));
      let pickedCount = 0;

      while (pickedCount < needed) {
        let progressed = false;
        for (const key of subtopicKeys) {
          if (pickedCount >= needed) break;
          const bucket = subtopicBuckets.get(key);
          if (!bucket || bucket.length === 0) continue;
          const next = bucket.shift()!;
          keptIds.push(next.id);
          pickedCount++;
          progressed = true;
        }
        if (!progressed) break;
      }
    }

    if (keptIds.length < targetQuota) {
      shortfalls[cat] = targetQuota - keptIds.length;
    }
  }

  const selectedIds = [...keptByCategory.TWK, ...keptByCategory.TIU, ...keptByCategory.TKP];
  const counts: Record<QuestionCategory, number> = {
    TWK: keptByCategory.TWK.length,
    TIU: keptByCategory.TIU.length,
    TKP: keptByCategory.TKP.length,
  };
  const reusedCount = selectedIds.reduce((acc, id) => {
    const q = questionById.get(id);
    return acc + ((q?.otherPackageCount ?? 0) > 0 ? 1 : 0);
  }, 0);

  return {
    selectedIds,
    counts,
    shortfalls,
    reusedCount,
  };
}

export const CATEGORY_LABELS: Record<QuestionCategory, string> = {
  TWK: "Tes Wawasan Kebangsaan",
  TIU: "Tes Intelegensia Umum",
  TKP: "Tes Karakteristik Pribadi",
};

export const CATEGORY_SHORT_DESC: Record<QuestionCategory, string> = {
  TWK: "Nasionalisme, Integritas, Bela Negara, Pilar Negara & Bahasa Negara",
  TIU: "Verbal, Numerik (Berhitung/Deret/Cerita) & Figural (Geometri/Pola)",
  TKP: "Pelayanan Publik, Jejaring, Sosial Budaya, TIK, Profesionalisme & Anti Radikalisme",
};

export const CPNS_SUBTOPICS: Record<QuestionCategory, readonly string[]> = {
  TWK: [
    "Nasionalisme",
    "Integritas",
    "Bela Negara",
    "Pilar Negara",
    "Bahasa Negara",
  ],
  TIU: [
    "Verbal - Analogi",
    "Verbal - Silogisme",
    "Verbal - Analitis",
    "Numerik - Berhitung",
    "Numerik - Deret Angka",
    "Numerik - Perbandingan Kuantitatif",
    "Numerik - Soal Cerita",
    "Figural - Analogi",
    "Figural - Ketidaksamaan",
    "Figural - Serial",
  ],
  TKP: [
    "Pelayanan Publik",
    "Jejaring Kerja",
    "Sosial Budaya",
    "Teknologi Informasi dan Komunikasi",
    "Profesionalisme",
    "Anti Radikalisme",
  ],
};

export const SPECIAL_PASSING_GRADES = [
  {
    id: "umum",
    label: "Kebutuhan Umum",
    description: "TWK ≥ 65, TIU ≥ 80, dan TKP ≥ 166",
    check: (twk: number, tiu: number, tkp: number) =>
      twk >= 65 && tiu >= 80 && tkp >= 166,
  },
  {
    id: "cumlaude_diaspora",
    label: "Cumlaude / Diaspora",
    description: "Kumulatif ≥ 311 dan TIU ≥ 85",
    check: (twk: number, tiu: number, tkp: number) =>
      twk + tiu + tkp >= 311 && tiu >= 85,
  },
  {
    id: "disabilitas_papua",
    label: "Disabilitas / Putra-Putri Papua",
    description: "Kumulatif ≥ 286 dan TIU ≥ 60",
    check: (twk: number, tiu: number, tkp: number) =>
      twk + tiu + tkp >= 286 && tiu >= 60,
  },
] as const;

export const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  mudah: "Mudah",
  sedang: "Sedang",
  sulit: "Sulit",
};

export const REVEAL_POLICY_LABELS: Record<RevealPolicy, string> = {
  after_submit: "Langsung setelah submit",
  after_period_end: "Setelah periode tryout berakhir",
};

export interface PassingGradeConfig {
  twkPassingGrade: number;
  tiuPassingGrade: number;
  tkpPassingGrade: number;
}

export interface ScoreBreakdown {
  twkScore: number;
  tiuScore: number;
  tkpScore: number;
  totalScore: number;
  passedTwk: boolean;
  passedTiu: boolean;
  passedTkp: boolean;
  passedAll: boolean;
}

export function evaluatePassingGrade(
  scores: { twkScore: number; tiuScore: number; tkpScore: number },
  config: PassingGradeConfig,
): ScoreBreakdown {
  const twkScore = Math.max(0, scores.twkScore);
  const tiuScore = Math.max(0, scores.tiuScore);
  const tkpScore = Math.max(0, scores.tkpScore);
  const totalScore = twkScore + tiuScore + tkpScore;

  const passedTwk = twkScore >= config.twkPassingGrade;
  const passedTiu = tiuScore >= config.tiuPassingGrade;
  const passedTkp = tkpScore >= config.tkpPassingGrade;

  return {
    twkScore,
    tiuScore,
    tkpScore,
    totalScore,
    passedTwk,
    passedTiu,
    passedTkp,
    passedAll: passedTwk && passedTiu && passedTkp,
  };
}

export function validateOptionScores(
  category: QuestionCategory,
  options: Array<{ key: OptionKey; score: number }>,
): { valid: true } | { valid: false; message: string } {
  if (options.length !== 5) {
    return { valid: false, message: "Setiap soal wajib memiliki tepat 5 opsi (A–E)." };
  }

  const keys = new Set(options.map((o) => o.key));
  if (keys.size !== 5 || OPTION_KEYS.some((k) => !keys.has(k))) {
    return { valid: false, message: "Kunci opsi harus lengkap dan unik: A, B, C, D, E." };
  }

  const scores = options.map((o) => Number(o.score));
  if (scores.some((s) => !Number.isInteger(s))) {
    return { valid: false, message: "Skor setiap opsi harus berupa bilangan bulat." };
  }

  if (category === "TKP") {
    const sorted = [...scores].sort((a, b) => a - b);
    const expected = [1, 2, 3, 4, 5];
    const ok = expected.every((val, idx) => sorted[idx] === val);
    if (!ok) {
      return {
        valid: false,
        message: "Soal TKP wajib memiliki bobot nilai unik 1, 2, 3, 4, dan 5.",
      };
    }
    return { valid: true };
  }

  // TWK or TIU: exactly one option with +5, four options with 0
  const fives = scores.filter((s) => s === 5).length;
  const zeros = scores.filter((s) => s === 0).length;
  if (fives !== 1 || zeros !== 4) {
    return {
      valid: false,
      message: `Soal ${category} wajib memiliki tepat 1 jawaban benar (skor 5) dan 4 opsi salah (skor 0).`,
    };
  }
  return { valid: true };
}

export interface LeaderboardEntry {
  attemptId: string;
  passedAll: boolean;
  totalScore: number;
  tkpScore: number;
  tiuScore: number;
  twkScore: number;
  submittedAt: Date | string | null;
}

/**
 * Urutan ranking resmi SKD CPNS:
 * 1. Lulus semua passing grade
 * 2. Total skor tertinggi
 * 3. Skor TKP tertinggi
 * 4. Skor TIU tertinggi
 * 5. Skor TWK tertinggi
 * 6. Waktu selesai lebih cepat
 */
export function compareLeaderboardEntries(
  a: LeaderboardEntry,
  b: LeaderboardEntry,
): number {
  if (a.passedAll !== b.passedAll) return a.passedAll ? -1 : 1;
  if (a.totalScore !== b.totalScore) return b.totalScore - a.totalScore;
  if (a.tkpScore !== b.tkpScore) return b.tkpScore - a.tkpScore;
  if (a.tiuScore !== b.tiuScore) return b.tiuScore - a.tiuScore;
  if (a.twkScore !== b.twkScore) return b.twkScore - a.twkScore;

  const ta = a.submittedAt ? new Date(a.submittedAt).getTime() : Number.MAX_SAFE_INTEGER;
  const tb = b.submittedAt ? new Date(b.submittedAt).getTime() : Number.MAX_SAFE_INTEGER;
  return ta - tb;
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const rand = new Uint32Array(1);
    crypto.getRandomValues(rand);
    const j = rand[0] % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function computeAttemptEndsAt(params: {
  startedAt: Date;
  durationMinutes: number;
  availableUntil?: Date | null;
  enforceHardCutoff?: boolean;
}): { endsAt: Date; cutoffTruncated: boolean } {
  const normalEndMs = params.startedAt.getTime() + params.durationMinutes * 60 * 1000;
  if (params.enforceHardCutoff && params.availableUntil) {
    const cutoffMs = params.availableUntil.getTime();
    if (cutoffMs < normalEndMs) {
      return {
        endsAt: new Date(Math.max(params.startedAt.getTime(), cutoffMs)),
        cutoffTruncated: true,
      };
    }
  }
  return { endsAt: new Date(normalEndMs), cutoffTruncated: false };
}

export function isWithinGracePeriod(
  nowMs: number,
  endsAtMs: number,
  graceMs: number = CPNS_DEFAULTS.answerGraceMs,
): boolean {
  return nowMs <= endsAtMs + graceMs;
}

export function formatDurationId(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatMinutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} menit`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h} jam ${m} menit`;
}

export function formatDateTimeId(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatRelativeRemainingId(target: Date | string, now: Date = new Date()): string {
  const targetMs = typeof target === "string" ? new Date(target).getTime() : target.getTime();
  const diffMs = targetMs - now.getTime();
  if (diffMs <= 0) return "Berakhir";
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days} hari ${hours} jam lagi`;
  if (hours > 0) return `${hours} jam ${mins} menit lagi`;
  return `${Math.max(1, mins)} menit lagi`;
}

export function canRevealExplanation(params: {
  mode: ExamMode;
  status: AttemptStatus;
  revealPolicy?: RevealPolicy | null;
  availableUntil?: Date | string | null;
  now?: Date;
}): { allowed: boolean; reason?: string; unlockAt?: Date | null } {
  if (params.status === "in_progress") {
    return { allowed: false, reason: "Selesaikan ujian terlebih dahulu untuk membuka pembahasan." };
  }
  if (params.mode === "practice") {
    return { allowed: true };
  }
  const policy = params.revealPolicy ?? "after_submit";
  if (policy === "after_submit") {
    return { allowed: true };
  }
  if (!params.availableUntil) {
    return { allowed: true };
  }
  const cutoff =
    typeof params.availableUntil === "string"
      ? new Date(params.availableUntil)
      : params.availableUntil;
  const now = params.now ?? new Date();
  if (now.getTime() >= cutoff.getTime()) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `Pembahasan akan dibuka otomatis setelah periode tryout berakhir (${formatDateTimeId(cutoff)}).`,
    unlockAt: cutoff,
  };
}
