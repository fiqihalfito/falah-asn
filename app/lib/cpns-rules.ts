export type OptionKey = "A" | "B" | "C" | "D" | "E";
export type QuestionCategory = "TWK" | "TIU" | "TKP";
export type QuestionDifficulty = "mudah" | "sedang" | "sulit";
export type ExamMode = "tryout_skd" | "practice";
export type PackageStatus = "draft" | "published" | "archived";
export type AttemptStatus = "in_progress" | "submitted" | "expired";
export type RevealPolicy = "after_submit" | "after_period_end";

export const OPTION_KEYS: readonly OptionKey[] = ["A", "B", "C", "D", "E"] as const;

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
