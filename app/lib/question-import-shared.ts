import { z } from "zod";
import {
  CPNS_DEFAULTS,
  CPNS_SUBTOPICS,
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

export type DuplicateInfo = {
  source: "database" | "batch";
  existingQuestionId?: string;
  firstRowNumber?: number;
};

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
  duplicate?: DuplicateInfo | null;
};

export type ExportableQuestion = {
  category: QuestionCategory;
  subtopic: string;
  difficulty: QuestionDifficulty;
  stem: string;
  stemSvg?: string | null;
  stemImageUrl?: string | null;
  options: QuestionOption[];
  explanation: string;
  explanationSvg?: string | null;
};

export type AiPromptOptions = {
  category: QuestionCategory | "MIXED";
  count: number;
  subtopic?: string;
  difficulty?: QuestionDifficulty | "campuran";
  format: "json" | "csv";
  includeSvgFigural?: boolean;
};

const VALID_CATEGORIES = new Set<QuestionCategory>(["TWK", "TIU", "TKP"]);
const VALID_DIFFICULTIES = new Set<QuestionDifficulty>(["mudah", "sedang", "sulit"]);

const CSV_EXPORT_HEADERS = [
  "category",
  "subtopic",
  "difficulty",
  "stem",
  "stem_svg",
  "stem_image_url",
  "option_a",
  "score_a",
  "svg_a",
  "option_b",
  "score_b",
  "svg_b",
  "option_c",
  "score_c",
  "svg_c",
  "option_d",
  "score_d",
  "svg_d",
  "option_e",
  "score_e",
  "svg_e",
  "explanation",
  "explanation_svg",
] as const;

/**
 * Menghapus BOM dan mengekstrak isi dari markdown code fence (```json / ```csv / ```)
 * meskipun AI menambahkan teks pengantar/penutup di luar blok kode.
 */
export function stripAiCodeFences(raw: string): {
  content: string;
  fenceLang: "json" | "csv" | null;
} {
  const cleaned = raw.replace(/^\uFEFF/, "").trim();

  // Prioritaskan blok fence yang berdiri di awal baris
  const blockMatch = cleaned.match(
    /(?:^|\r?\n)[ \t]*```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?[ \t]*```(?=[ \t]*(?:\r?\n|$))/,
  );
  if (blockMatch) {
    const langRaw = (blockMatch[1] ?? "").trim().toLowerCase();
    const fenceLang: "json" | "csv" | null =
      langRaw === "json" ? "json" : langRaw === "csv" ? "csv" : null;
    return {
      content: (blockMatch[2] ?? "").replace(/^\uFEFF/, "").trim(),
      fenceLang,
    };
  }

  // Fallback untuk fence satu baris (contoh: ```json [{"a":1}] ```)
  const inlineMatch = cleaned.match(/```([a-zA-Z0-9_-]*)[ \t]+([\s\S]*?)```/);
  if (inlineMatch) {
    const langRaw = (inlineMatch[1] ?? "").trim().toLowerCase();
    const fenceLang: "json" | "csv" | null =
      langRaw === "json" ? "json" : langRaw === "csv" ? "csv" : null;
    return {
      content: (inlineMatch[2] ?? "").replace(/^\uFEFF/, "").trim(),
      fenceLang,
    };
  }

  return { content: cleaned, fenceLang: null };
}

/**
 * Deteksi otomatis format import (JSON atau CSV) dari teks mentah atau hasil AI.
 */
export function detectImportFormat(raw: string): "json" | "csv" {
  const { content, fenceLang } = stripAiCodeFences(raw);
  if (fenceLang) return fenceLang;
  return content.startsWith("[") || content.startsWith("{") ? "json" : "csv";
}

/**
 * Normalisasi stem pertanyaan untuk deteksi duplikat (trim, lowercase, rapikan spasi).
 */
export function normalizeStemForDedupe(stem: string): string {
  return stem.trim().toLowerCase().replace(/\s+/g, " ");
}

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

function toNullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function normalizeRawQuestion(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const category =
    typeof obj.category === "string" ? obj.category.trim().toUpperCase() : obj.category;
  const rawDifficulty =
    typeof obj.difficulty === "string" ? obj.difficulty.trim().toLowerCase() : obj.difficulty;
  const difficulty =
    rawDifficulty === "" || rawDifficulty === undefined || rawDifficulty === null
      ? "sedang"
      : rawDifficulty;

  const options = Array.isArray(obj.options)
    ? obj.options.map((opt) => {
        if (!opt || typeof opt !== "object" || Array.isArray(opt)) return opt;
        const optObj = opt as Record<string, unknown>;
        return {
          ...optObj,
          key:
            typeof optObj.key === "string"
              ? optObj.key.trim().toUpperCase()
              : optObj.key,
        };
      })
    : obj.options;

  return {
    ...obj,
    category,
    difficulty,
    options,
  };
}

function extractPartialOptions(
  rawOptions: unknown,
  sanitizeFieldSvg: (rawSvg: string | null | undefined, label: string) => string | null,
  sanitizeFieldUrl: (rawUrl: string | null | undefined) => string | null,
): QuestionOption[] {
  const list = Array.isArray(rawOptions) ? rawOptions : [];
  return OPTION_KEYS.map((key, idx) => {
    const byKey = list.find((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const k = (item as Record<string, unknown>).key;
      return typeof k === "string" && k.trim().toUpperCase() === key;
    }) as Record<string, unknown> | undefined;

    let candidate = byKey;
    if (!candidate) {
      const positional = list[idx];
      if (positional && typeof positional === "object" && !Array.isArray(positional)) {
        const posObj = positional as Record<string, unknown>;
        const posKey =
          typeof posObj.key === "string" ? posObj.key.trim().toUpperCase() : "";
        if (!posKey || !OPTION_KEYS.includes(posKey as OptionKey)) {
          candidate = posObj;
        }
      }
    }

    if (!candidate) {
      return { key, text: "", svg: null, imageUrl: null, score: 0 };
    }

    const rawScore = candidate.score;
    const numericScore =
      rawScore === "" || rawScore === null || rawScore === undefined
        ? 0
        : Number(rawScore);

    return {
      key,
      text: typeof candidate.text === "string" ? candidate.text.trim() : "",
      svg: sanitizeFieldSvg(toNullableString(candidate.svg), `SVG Opsi ${key}`),
      imageUrl: sanitizeFieldUrl(toNullableString(candidate.imageUrl)),
      score: Number.isFinite(numericScore) ? Math.trunc(numericScore) : 0,
    };
  });
}

/**
 * Validasi dan sanitasi 1 objek soal.
 * Menormalkan category (uppercase), difficulty (lowercase), dan option.key (uppercase).
 * Jika validasi Zod gagal, field parsial dan array 5 opsi (A–E) tetap dipertahankan
 * agar inline editor dapat memperbaiki baris tanpa kehilangan data.
 */
export function validateSingleQuestionInput(
  raw: unknown,
  rowNumber = 1,
): ValidatedImportRow {
  const normalized = normalizeRawQuestion(raw);
  const parsed = ImportQuestionSchema.safeParse(normalized);
  const errors: string[] = [];
  const warnings: string[] = [];

  const sanitizeFieldSvg = (
    svgInput: string | null | undefined,
    label: string,
  ): string | null => {
    if (!svgInput || svgInput.trim() === "") return null;
    const svgCheck = sanitizeSvgServer(svgInput);
    if (!svgCheck.valid) {
      errors.push(`${label}: ${svgCheck.error}`);
      return null;
    }
    warnings.push(...svgCheck.warnings.map((w) => `${label}: ${w}`));
    return svgCheck.sanitized || null;
  };

  const validateUrl = (u?: string | null): string | null => {
    if (!u || u.trim() === "") return null;
    const trimmed = u.trim();
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("/")) {
      errors.push("URL gambar hanya boleh menggunakan https:// atau path lokal /...");
      return null;
    }
    return trimmed;
  };

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join(".") || "baris"}: ${issue.message}`);
    }

    const fallbackCategory: QuestionCategory =
      typeof normalized.category === "string" &&
      VALID_CATEGORIES.has(normalized.category as QuestionCategory)
        ? (normalized.category as QuestionCategory)
        : "TWK";

    const fallbackDifficulty: QuestionDifficulty =
      typeof normalized.difficulty === "string" &&
      VALID_DIFFICULTIES.has(normalized.difficulty as QuestionDifficulty)
        ? (normalized.difficulty as QuestionDifficulty)
        : "sedang";

    const cleanStemSvg = sanitizeFieldSvg(
      toNullableString(normalized.stemSvg),
      "SVG Soal",
    );
    const cleanExplanationSvg = sanitizeFieldSvg(
      toNullableString(normalized.explanationSvg),
      "SVG Pembahasan",
    );
    const cleanStemImageUrl = validateUrl(toNullableString(normalized.stemImageUrl));
    const partialOptions = extractPartialOptions(
      normalized.options,
      sanitizeFieldSvg,
      validateUrl,
    );

    const scoreCheck = validateOptionScores(fallbackCategory, partialOptions);
    if (!scoreCheck.valid) {
      errors.push(scoreCheck.message);
    }

    return {
      rowNumber,
      category: fallbackCategory,
      subtopic:
        typeof normalized.subtopic === "string"
          ? normalized.subtopic.trim()
          : String(normalized.subtopic ?? "").trim(),
      difficulty: fallbackDifficulty,
      stem:
        typeof normalized.stem === "string"
          ? normalized.stem.trim()
          : String(normalized.stem ?? "").trim(),
      stemSvg: cleanStemSvg,
      stemImageUrl: cleanStemImageUrl,
      options: partialOptions,
      explanation:
        typeof normalized.explanation === "string"
          ? normalized.explanation.trim()
          : String(normalized.explanation ?? "").trim(),
      explanationSvg: cleanExplanationSvg,
      errors,
      warnings,
      isValid: false,
    };
  }

  const data = parsed.data;

  // 1. Validasi aturan skor TWK/TIU/TKP
  const scoreCheck = validateOptionScores(data.category, data.options);
  if (!scoreCheck.valid) {
    errors.push(scoreCheck.message);
  }

  // 2. Sanitasi stemSvg & explanationSvg
  const cleanStemSvg = sanitizeFieldSvg(data.stemSvg, "SVG Soal");
  const cleanExplanationSvg = sanitizeFieldSvg(data.explanationSvg, "SVG Pembahasan");

  // 3. Sanitasi opsi SVG + imageUrl
  const cleanOptions: QuestionOption[] = OPTION_KEYS.map((key) => {
    const found = data.options.find((o) => o.key === key);
    if (!found) {
      return { key, text: "", svg: null, imageUrl: null, score: 0 };
    }
    return {
      key,
      text: found.text,
      svg: sanitizeFieldSvg(found.svg, `SVG Opsi ${key}`),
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

/**
 * Menandai duplikat intra-batch (baris ke-2 dst dengan stem ternormalisasi yang sama).
 * Tidak menimpa duplicate.source === "database" dan membersihkan tanda "batch" basi.
 */
export function annotateBatchDuplicates(
  rows: ValidatedImportRow[],
): ValidatedImportRow[] {
  const firstSeen = new Map<string, number>();

  return rows.map((row) => {
    const key = normalizeStemForDedupe(row.stem);
    const existingDup = row.duplicate ?? null;

    if (key === "") {
      if (existingDup?.source === "database") {
        return row;
      }
      return existingDup?.source === "batch" ? { ...row, duplicate: null } : row;
    }

    const firstRowNumber = firstSeen.get(key);
    if (firstRowNumber === undefined) {
      firstSeen.set(key, row.rowNumber);
      if (existingDup?.source === "database") {
        return row;
      }
      return existingDup?.source === "batch" ? { ...row, duplicate: null } : row;
    }

    if (existingDup?.source === "database") {
      return row;
    }

    return {
      ...row,
      duplicate: {
        source: "batch",
        firstRowNumber,
      },
    };
  });
}

export function parseQuestionsImportContent(
  content: string,
  format: "auto" | "csv" | "json" = "auto",
): {
  rows: ValidatedImportRow[];
  detectedFormat: "csv" | "json";
  parseError?: string;
} {
  const { content: stripped, fenceLang } = stripAiCodeFences(content);
  const detectedFormat: "csv" | "json" =
    format === "auto"
      ? fenceLang ?? (stripped.startsWith("[") || stripped.startsWith("{") ? "json" : "csv")
      : format;

  if (!stripped.trim()) {
    return { rows: [], detectedFormat, parseError: "Konten file kosong." };
  }

  if (detectedFormat === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(stripped);
    } catch (e) {
      return {
        rows: [],
        detectedFormat,
        parseError: `Format JSON tidak valid: ${e instanceof Error ? e.message : String(e)}`,
      };
    }

    let items: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.questions)) {
        items = obj.questions;
      } else if (Array.isArray(obj.data)) {
        items = obj.data;
      }
    }

    if (!items) {
      return {
        rows: [],
        detectedFormat,
        parseError:
          "Root JSON harus berupa array [ ... ] atau objek { questions: [ ... ] } / { data: [ ... ] } berisi daftar soal.",
      };
    }

    const validatedRows = items.map((item, idx) =>
      validateSingleQuestionInput(item, idx + 1),
    );
    return {
      rows: annotateBatchDuplicates(validatedRows),
      detectedFormat,
    };
  }

  // Format CSV
  const table = parseCsvRfc4180(stripped);
  if (table.length < 2) {
    return {
      rows: [],
      detectedFormat,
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
      detectedFormat,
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
      difficulty: get("difficulty").toLowerCase() || "sedang",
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

    rows.push(validateSingleQuestionInput(candidate, i + 1));
  }

  return {
    rows: annotateBatchDuplicates(rows),
    detectedFormat,
  };
}

/**
 * Membuat prompt bahasa Indonesia siap salin untuk meminta AI membuat soal CPNS
 * dalam format JSON atau CSV yang langsung kompatibel dengan importer.
 */
export function buildAiPromptTemplate(opts: AiPromptOptions): string {
  const categoryLabel =
    opts.category === "MIXED" ? "campuran TWK, TIU, dan TKP" : opts.category;
  const difficultyLabel = opts.difficulty ?? "campuran";
  const shouldIncludeSvg = Boolean(opts.includeSvgFigural);

  const subtopicLines =
    opts.category === "MIXED"
      ? (["TWK", "TIU", "TKP"] as const).map(
          (cat) => `- **${cat}**: ${CPNS_SUBTOPICS[cat].join(", ")}`,
        )
      : [`- **${opts.category}**: ${CPNS_SUBTOPICS[opts.category].join(", ")}`];

  const subtopicFilterLine = opts.subtopic?.trim()
    ? `Fokus khusus subtopik: **${opts.subtopic.trim()}**.`
    : "Sebarkan soal secara proporsional sesuai daftar subtopik resmi di bawah.";

  const compositionLine =
    opts.category === "MIXED" && opts.count === CPNS_DEFAULTS.totalQuestions
      ? `\n### Komposisi Resmi SKD CPNS (WAJIB)
- **TWK**: tepat **${CPNS_DEFAULTS.twkCount} soal**
- **TIU**: tepat **${CPNS_DEFAULTS.tiuCount} soal**
- **TKP**: tepat **${CPNS_DEFAULTS.tkpCount} soal**
- **Total**: **${CPNS_DEFAULTS.totalQuestions} soal**
`
      : "";

  const schemaSection =
    opts.format === "json"
      ? `### Format Output: JSON
Keluarkan **hanya** satu blok kode \`\`\`json ... \`\`\` berisi array JSON dengan struktur persis berikut:
\`\`\`json
[
  {
    "category": "${opts.category === "MIXED" ? "TIU" : opts.category}",
    "subtopic": "${
      opts.subtopic?.trim() ||
      (opts.category === "MIXED" ? "Numerik - Berhitung" : CPNS_SUBTOPICS[opts.category][0])
    }",
    "difficulty": "${difficultyLabel === "campuran" ? "sedang" : difficultyLabel}",
    "stem": "Teks pertanyaan lengkap (minimal 5 karakter).",
    "stemSvg": null,
    "stemImageUrl": null,
    "options": [
      { "key": "A", "text": "Opsi A", "score": ${opts.category === "TKP" ? 1 : 0} },
      { "key": "B", "text": "Opsi B", "score": ${opts.category === "TKP" ? 2 : 5} },
      { "key": "C", "text": "Opsi C", "score": ${opts.category === "TKP" ? 3 : 0} },
      { "key": "D", "text": "Opsi D", "score": ${opts.category === "TKP" ? 4 : 0} },
      { "key": "E", "text": "Opsi E", "score": ${opts.category === "TKP" ? 5 : 0} }
    ],
    "explanation": "Pembahasan lengkap, runtut, dan jelas.",
    "explanationSvg": null
  }
]
\`\`\`
Catatan JSON:
- Setiap soal wajib memiliki tepat 5 opsi dengan \`key\`: \`"A"\`, \`"B"\`, \`"C"\`, \`"D"\`, \`"E"\`.
- \`stemSvg\`, \`stemImageUrl\`, \`explanationSvg\`, dan \`option.svg\` bersifat opsional (isi \`null\` atau hapus properti jika tidak dipakai).
- Escape backslash LaTeX di dalam string JSON (contoh: \`"$\\\\frac{2}{5} + \\\\frac{3}{10}$"\`) dan escape tanda kutip ganda SVG sebagai \`\\"\`.`
      : `### Format Output: CSV (RFC-4180)
Keluarkan **hanya** satu blok kode \`\`\`csv ... \`\`\` dengan header **persis** berikut:
\`\`\`csv
${CSV_EXPORT_HEADERS.join(",")}
\`\`\`
Catatan CSV:
- Bungkus setiap sel yang mengandung koma, tanda kutip ganda, LaTeX, atau baris baru dengan tanda kutip ganda \`"..."\`.
- Di dalam sel berkutip, escape tanda kutip ganda \`"\` menjadi dua kutip ganda \`""\`.
- Kolom opsional (\`stem_svg\`, \`stem_image_url\`, \`svg_a\`..\`svg_e\`, \`explanation_svg\`) boleh dibiarkan kosong.`;

  const svgSection = shouldIncludeSvg
    ? `
### Panduan SVG Figural Aman (Jika Menyertakan Soal Figural)
- Wajib berupa satu elemen root \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">...</svg>\`.
- Gunakan \`currentColor\` untuk \`fill\` dan \`stroke\` agar otomatis menyesuaikan mode terang/gelap.
- **Dilarang keras** menggunakan tag \`<script>\`, \`<style>\`, \`<foreignObject>\`, \`<image>\`, \`<use>\`, \`<animate>\`, \`<animateTransform>\`, event handler \`on*\`, maupun atribut \`href\` / \`xlink:href\`.
- Gunakan elemen geometris standar (\`g\`, \`path\`, \`circle\`, \`ellipse\`, \`rect\`, \`line\`, \`polyline\`, \`polygon\`, \`text\`).`
    : "";

  return `Buatkan **${opts.count} soal latihan SKD CPNS** kategori **${categoryLabel}** dengan tingkat kesulitan **${difficultyLabel}**.
${subtopicFilterLine}
${compositionLine}
### Aturan Penilaian Resmi CPNS (WAJIB)
- **TWK & TIU**: Wajib memiliki **tepat 1 opsi benar dengan skor \`5\`** dan **4 opsi salah dengan skor \`0\`**.
- **TKP**: Wajib memiliki **bobot nilai unik \`1\`, \`2\`, \`3\`, \`4\`, dan \`5\`** (setiap angka muncul tepat satu kali di opsi A–E).
- Nilai \`difficulty\` hanya boleh: \`mudah\`, \`sedang\`, atau \`sulit\`.

### Daftar Subtopik Resmi
${subtopicLines.join("\n")}

### Aturan Penulisan LaTeX
- Gunakan \`$...$\` untuk rumus inline dan \`$$...$$\` untuk rumus blok.${
    opts.format === "json"
      ? "\n- Karena format output JSON, pastikan backslash ditulis ganda (`\\\\frac`, `\\\\sqrt`, `\\\\times`, `\\\\implies`)."
      : "\n- Di format CSV, bungkus sel yang mengandung koma atau LaTeX dengan tanda kutip ganda `\"...\"`."
  }
${svgSection}

${schemaSection}

Pastikan setiap soal orisinal, tidak duplikat, bahasa Indonesia baku sesuai PUEBI/EYD V, dan pembahasan benar-benar sesuai kunci jawaban.`;
}

function escapeCsvField(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialisasi daftar soal ke JSON terformat (indent 2 spasi) sesuai skema import.
 */
export function serializeQuestionsToJson(rows: ExportableQuestion[]): string {
  const payload = rows.map((q) => {
    const item: Record<string, unknown> = {
      category: q.category,
      subtopic: q.subtopic,
      difficulty: q.difficulty,
      stem: q.stem,
    };
    if (q.stemSvg) item.stemSvg = q.stemSvg;
    if (q.stemImageUrl) item.stemImageUrl = q.stemImageUrl;
    item.options = OPTION_KEYS.map((key) => {
      const opt = q.options.find((o) => o.key === key);
      const serializedOpt: Record<string, unknown> = {
        key,
        text: opt?.text ?? "",
        score: opt?.score ?? 0,
      };
      if (opt?.svg) serializedOpt.svg = opt.svg;
      if (opt?.imageUrl) serializedOpt.imageUrl = opt.imageUrl;
      return serializedOpt;
    });
    item.explanation = q.explanation;
    if (q.explanationSvg) item.explanationSvg = q.explanationSvg;
    return item;
  });

  return JSON.stringify(payload, null, 2);
}

/**
 * Serialisasi daftar soal ke CSV RFC-4180 yang langsung bisa di-import kembali.
 */
export function serializeQuestionsToCsv(rows: ExportableQuestion[]): string {
  const lines: string[] = [CSV_EXPORT_HEADERS.join(",")];

  for (const q of rows) {
    const optionMap = new Map(q.options.map((o) => [o.key, o]));
    const optA = optionMap.get("A");
    const optB = optionMap.get("B");
    const optC = optionMap.get("C");
    const optD = optionMap.get("D");
    const optE = optionMap.get("E");

    const fields = [
      q.category,
      q.subtopic,
      q.difficulty,
      q.stem,
      q.stemSvg ?? "",
      q.stemImageUrl ?? "",
      optA?.text ?? "",
      optA?.score ?? 0,
      optA?.svg ?? "",
      optB?.text ?? "",
      optB?.score ?? 0,
      optB?.svg ?? "",
      optC?.text ?? "",
      optC?.score ?? 0,
      optC?.svg ?? "",
      optD?.text ?? "",
      optD?.score ?? 0,
      optD?.svg ?? "",
      optE?.text ?? "",
      optE?.score ?? 0,
      optE?.svg ?? "",
      q.explanation,
      q.explanationSvg ?? "",
    ];

    lines.push(fields.map(escapeCsvField).join(","));
  }

  return lines.join("\n");
}
