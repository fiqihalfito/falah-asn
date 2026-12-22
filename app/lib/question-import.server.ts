import { z } from "zod";
import {
  OPTION_KEYS,
  validateOptionScores,
  type OptionKey,
  type QuestionCategory,
  type QuestionDifficulty,
} from "./cpns-rules";
import { sanitizeSvgServer } from "./svg-sanitizer";
import type { QuestionOption } from "~/db/schema";

const OptionSchema = z.object({
  key: z.enum(["A", "B", "C", "D", "E"]),
  text: z.string().trim().min(1, "Teks opsi wajib diisi."),
  svg: z.string().nullable().optional(),
  imageUrl: z.string().nullable().optional(),
  score: z.coerce.number().int("Skor opsi harus bilangan bulat."),
});

const ImportQuestionSchema = z.object({
  category: z.enum(["TWK", "TIU", "TKP"]),
  subtopic: z.string().trim().min(1, "Subtopik wajib diisi."),
  difficulty: z.enum(["mudah", "sedang", "sulit"]).default("sedang"),
  stem: z.string().trim().min(5, "Pertanyaan (stem) minimal 5 karakter."),
  stemSvg: z.string().nullable().optional(),
  stemImageUrl: z.string().nullable().optional(),
  options: z.array(OptionSchema).length(5, "Wajib memiliki tepat 5 opsi (A–E)."),
  explanation: z.string().trim().min(1, "Pembahasan wajib diisi."),
  explanationSvg: z.string().nullable().optional(),
});

export type ValidatedImportRow = {
  rowNumber: number;
  category: QuestionCategory;
  subtopic: string;
  difficulty: QuestionDifficulty;
  stem: string;
  stemSvg: string | null;
  stemImageUrl: string | null;
  options: QuestionOption[];
  explanation: string;
  explanationSvg: string | null;
  errors: string[];
  warnings: string[];
  isValid: boolean;
};

/**
 * Parser CSV RFC-4180 murni TypeScript (mendukung tanda kutip ganda, koma di dalam LaTeX, dan baris baru dalam SVG).
 */
export function parseCsvRfc4180(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      if (row.some((c) => c.trim() !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((c) => c.trim() !== "")) {
    rows.push(row);
  }

  return rows;
}

function validateAndSanitizeQuestionObject(
  raw: unknown,
  rowNumber: number,
): ValidatedImportRow {
  const parsed = ImportQuestionSchema.safeParse(raw);
  const fallbackRaw = (raw ?? {}) as Record<string, unknown>;

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `${i.path.join(".") || "baris"}: ${i.message}`,
    );
    return {
      rowNumber,
      category: (fallbackRaw.category as QuestionCategory) || "TWK",
      subtopic: String(fallbackRaw.subtopic ?? ""),
      difficulty: (fallbackRaw.difficulty as QuestionDifficulty) || "sedang",
      stem: String(fallbackRaw.stem ?? ""),
      stemSvg: null,
      stemImageUrl: null,
      options: [],
      explanation: String(fallbackRaw.explanation ?? ""),
      explanationSvg: null,
      errors: issues,
      warnings: [],
      isValid: false,
    };
  }

  const data = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Validasi aturan skor TWK/TIU/TKP
  const scoreCheck = validateOptionScores(data.category, data.options);
  if (!scoreCheck.valid) {
    errors.push(scoreCheck.message);
  }

  // 2. Sanitasi stemSvg
  let cleanStemSvg: string | null = null;
  if (data.stemSvg && data.stemSvg.trim() !== "") {
    const svgCheck = sanitizeSvgServer(data.stemSvg);
    if (!svgCheck.valid) {
      errors.push(`SVG Soal: ${svgCheck.error}`);
    } else {
      cleanStemSvg = svgCheck.sanitized || null;
      warnings.push(...svgCheck.warnings.map((w) => `SVG Soal: ${w}`));
    }
  }

  // 3. Sanitasi explanationSvg
  let cleanExplanationSvg: string | null = null;
  if (data.explanationSvg && data.explanationSvg.trim() !== "") {
    const svgCheck = sanitizeSvgServer(data.explanationSvg);
    if (!svgCheck.valid) {
      errors.push(`SVG Pembahasan: ${svgCheck.error}`);
    } else {
      cleanExplanationSvg = svgCheck.sanitized || null;
      warnings.push(...svgCheck.warnings.map((w) => `SVG Pembahasan: ${w}`));
    }
  }

  // 4. Sanitasi imageUrl opsional
  const validateUrl = (u?: string | null): string | null => {
    if (!u || u.trim() === "") return null;
    const trimmed = u.trim();
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("/")) {
      errors.push("URL gambar hanya boleh menggunakan https:// atau path lokal /...");
      return null;
    }
    return trimmed;
  };

  // 5. Sanitasi opsi SVG + imageUrl
  const cleanOptions: QuestionOption[] = OPTION_KEYS.map((key) => {
    const found = data.options.find((o) => o.key === key);
    if (!found) {
      return { key, text: "", score: 0 };
    }
    let optSvg: string | null = null;
    if (found.svg && found.svg.trim() !== "") {
      const svgCheck = sanitizeSvgServer(found.svg);
      if (!svgCheck.valid) {
        errors.push(`SVG Opsi ${key}: ${svgCheck.error}`);
      } else {
        optSvg = svgCheck.sanitized || null;
        warnings.push(...svgCheck.warnings.map((w) => `SVG Opsi ${key}: ${w}`));
      }
    }
    return {
      key,
      text: found.text,
      svg: optSvg,
      imageUrl: validateUrl(found.imageUrl),
      score: found.score,
    };
  });

  return {
    rowNumber,
    category: data.category,
    subtopic: data.subtopic,
    difficulty: data.difficulty,
    stem: data.stem,
    stemSvg: cleanStemSvg,
    stemImageUrl: validateUrl(data.stemImageUrl),
    options: cleanOptions,
    explanation: data.explanation,
    explanationSvg: cleanExplanationSvg,
    errors,
    warnings,
    isValid: errors.length === 0,
  };
}

export function parseQuestionsImportContent(
  content: string,
  format: "csv" | "json",
): { rows: ValidatedImportRow[]; parseError?: string } {
  if (!content.trim()) {
    return { rows: [], parseError: "Konten file kosong." };
  }

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (e) {
      return {
        rows: [],
        parseError: `Format JSON tidak valid: ${e instanceof Error ? e.message : String(e)}`,
      };
    }

    if (!Array.isArray(parsed)) {
      return { rows: [], parseError: "Root JSON harus berupa array [ ... ] berisi daftar soal." };
    }

    return {
      rows: parsed.map((item, idx) => validateAndSanitizeQuestionObject(item, idx + 1)),
    };
  }

  // Format CSV
  const table = parseCsvRfc4180(content);
  if (table.length < 2) {
    return {
      rows: [],
      parseError: "File CSV harus memiliki baris header dan minimal 1 baris data soal.",
    };
  }

  const headers = table[0].map((h) => h.trim().toLowerCase());
  const colIdx = (name: string) => headers.indexOf(name);

  const requiredCols = [
    "category",
    "subtopic",
    "stem",
    "option_a",
    "score_a",
    "option_b",
    "score_b",
    "option_c",
    "score_c",
    "option_d",
    "score_d",
    "option_e",
    "score_e",
    "explanation",
  ];
  const missing = requiredCols.filter((c) => colIdx(c) === -1);
  if (missing.length > 0) {
    return {
      rows: [],
      parseError: `Kolom CSV wajib tidak ditemukan: ${missing.join(", ")}`,
    };
  }

  const rows: ValidatedImportRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const r = table[i];
    const get = (name: string) => {
      const idx = colIdx(name);
      return idx >= 0 ? (r[idx] ?? "").trim() : "";
    };

    const candidate = {
      category: get("category").toUpperCase(),
      subtopic: get("subtopic"),
      difficulty: (get("difficulty").toLowerCase() || "sedang") as QuestionDifficulty,
      stem: get("stem"),
      stemSvg: get("stem_svg") || null,
      stemImageUrl: get("stem_image_url") || null,
      explanation: get("explanation"),
      explanationSvg: get("explanation_svg") || null,
      options: OPTION_KEYS.map((k) => {
        const lower = k.toLowerCase();
        return {
          key: k as OptionKey,
          text: get(`option_${lower}`),
          svg: get(`svg_${lower}`) || null,
          imageUrl: get(`image_${lower}`) || null,
          score: get(`score_${lower}`),
        };
      }),
    };

    rows.push(validateAndSanitizeQuestionObject(candidate, i + 1));
  }

  return { rows };
}

export function validateSingleQuestionInput(
  raw: Parameters<typeof validateAndSanitizeQuestionObject>[0],
): ValidatedImportRow {
  return validateAndSanitizeQuestionObject(raw, 1);
}
