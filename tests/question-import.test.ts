import { describe, expect, test } from "bun:test";
import {
  annotateBatchDuplicates,
  buildAiPromptTemplate,
  detectImportFormat,
  normalizeStemForDedupe,
  parseCsvRfc4180,
  parseQuestionsImportContent,
  serializeQuestionsToCsv,
  serializeQuestionsToJson,
  stripAiCodeFences,
  validateSingleQuestionInput,
  type ExportableQuestion,
} from "~/lib/question-import.server";

describe("question-import", () => {
  test("parses CSV template with LaTeX and SVG cleanly", async () => {
    const csv = await Bun.file("public/templates/contoh-import-soal.csv").text();
    const res = parseQuestionsImportContent(csv, "csv");
    expect(res.parseError).toBeUndefined();
    expect(res.detectedFormat).toBe("csv");
    expect(res.rows.length).toBe(4);
    expect(res.rows.every((r) => r.isValid)).toBe(true);
  });

  test("parses JSON template cleanly", async () => {
    const json = await Bun.file("public/templates/contoh-import-soal.json").text();
    const res = parseQuestionsImportContent(json, "json");
    expect(res.parseError).toBeUndefined();
    expect(res.detectedFormat).toBe("json");
    expect(res.rows.length).toBe(4);
    expect(res.rows.every((r) => r.isValid)).toBe(true);
  });

  test("handles multiline quoted SVG fields and commas inside LaTeX", () => {
    const csv = `category,subtopic,stem,stem_svg
TIU,Figural - Serial,"Deret $1, 2, 3$","<svg viewBox=""0 0 10 10"">
<circle cx=""5"" cy=""5"" r=""2""/>
</svg>"`;
    const table = parseCsvRfc4180(csv);
    expect(table.length).toBe(2);
    expect(table[1][2]).toBe("Deret $1, 2, 3$");
    expect(table[1][3]).toContain("<circle");
  });

  test("flags invalid TKP score scale and dangerous SVG in JSON dry-run", () => {
    const payload = JSON.stringify([
      {
        category: "TKP",
        subtopic: "Pelayanan Publik",
        stem: "Contoh soal TKP dengan bobot salah",
        stemSvg: "<svg><script>alert(1)</script></svg>",
        options: [
          { key: "A", text: "A", score: 5 },
          { key: "B", text: "B", score: 5 },
          { key: "C", text: "C", score: 3 },
          { key: "D", text: "D", score: 2 },
          { key: "E", text: "E", score: 1 },
        ],
        explanation: "Pembahasan",
      },
    ]);
    const res = parseQuestionsImportContent(payload, "json");
    expect(res.rows[0].isValid).toBe(false);
    expect(res.rows[0].errors.length).toBeGreaterThanOrEqual(2);
  });

  test("stripAiCodeFences extracts JSON and CSV with prose and BOM", () => {
    const jsonWithProse = `\uFEFFBerikut 1 soal TWK untuk Anda:\n\n\`\`\`json\n[{"category":"TWK"}]\n\`\`\`\n\nSemoga membantu!`;
    const jRes = stripAiCodeFences(jsonWithProse);
    expect(jRes.fenceLang).toBe("json");
    expect(jRes.content).toBe('[{"category":"TWK"}]');

    const csvWithProse = `\uFEFFIni format CSV:\n\`\`\`csv\ncategory,subtopic\nTWK,Integritas\n\`\`\`\nTerima kasih.`;
    const cRes = stripAiCodeFences(csvWithProse);
    expect(cRes.fenceLang).toBe("csv");
    expect(cRes.content).toBe("category,subtopic\nTWK,Integritas");

    const plainFence = `\uFEFF\`\`\`\n{"questions": []}\n\`\`\``;
    const pRes = stripAiCodeFences(plainFence);
    expect(pRes.fenceLang).toBeNull();
    expect(pRes.content).toBe('{"questions": []}');
  });

  test("detectImportFormat and auto-detect wrapper objects { questions: [...] } and { data: [...] }", () => {
    const wrapped = {
      questions: [
        {
          category: "twk",
          subtopic: "Integritas",
          difficulty: "MUDAH",
          stem: "Nilai utama seorang ASN dalam menolak gratifikasi adalah...",
          options: [
            { key: "a", text: "Integritas", score: 5 },
            { key: "b", text: "Kompromi", score: 0 },
            { key: "c", text: "Acuh", score: 0 },
            { key: "d", text: "Egois", score: 0 },
            { key: "e", text: "Lalai", score: 0 },
          ],
          explanation: "Integritas menolak segala bentuk gratifikasi.",
        },
      ],
    };
    const raw = `Tentu, ini soalnya:\n\`\`\`json\n${JSON.stringify(wrapped, null, 2)}\n\`\`\``;
    expect(detectImportFormat(raw)).toBe("json");
    expect(detectImportFormat("category,subtopic,stem\nTWK,Integritas,Contoh")).toBe("csv");
    expect(detectImportFormat('  [{"a":1}]')).toBe("json");
    expect(detectImportFormat('  {"data":[]}')).toBe("json");

    const parsed = parseQuestionsImportContent(raw, "auto");
    expect(parsed.parseError).toBeUndefined();
    expect(parsed.detectedFormat).toBe("json");
    expect(parsed.rows.length).toBe(1);
    expect(parsed.rows[0].isValid).toBe(true);
    expect(parsed.rows[0].category).toBe("TWK");
    expect(parsed.rows[0].difficulty).toBe("mudah");
    expect(parsed.rows[0].options[0].key).toBe("A");

    const dataWrapped = JSON.stringify({ data: wrapped.questions });
    const parsedData = parseQuestionsImportContent(dataWrapped, "auto");
    expect(parsedData.parseError).toBeUndefined();
    expect(parsedData.rows.length).toBe(1);
    expect(parsedData.rows[0].isValid).toBe(true);
  });

  test("preserves partial fields and 5 options (A-E) when Zod validation fails", () => {
    const svg = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="5"/></svg>';
    const row = validateSingleQuestionInput(
      {
        category: "tiu",
        subtopic: "Figural - Serial",
        difficulty: "SULIT",
        stem: "Perhatikan gambar berikut dan tentukan kelanjutannya.",
        stemSvg: svg,
        stemImageUrl: "https://example.com/fig.png",
        explanation: "Pola berputar 90 derajat.",
        explanationSvg: svg,
        options: [
          { key: "a", text: "Pola 1", score: 5 },
          { key: "b", text: "", score: 0 },
          { key: "c", text: "Pola 3", score: 0 },
          { key: "d", text: "Pola 4", score: 0 },
          { key: "e", text: "Pola 5", score: 0 },
        ],
      },
      3,
    );

    expect(row.isValid).toBe(false);
    expect(row.rowNumber).toBe(3);
    expect(row.category).toBe("TIU");
    expect(row.difficulty).toBe("sulit");
    expect(row.subtopic).toBe("Figural - Serial");
    expect(row.stem).toBe("Perhatikan gambar berikut dan tentukan kelanjutannya.");
    expect(row.stemSvg).toContain("<circle");
    expect(row.stemImageUrl).toBe("https://example.com/fig.png");
    expect(row.explanation).toBe("Pola berputar 90 derajat.");
    expect(row.explanationSvg).toContain("<circle");
    expect(row.options.length).toBe(5);
    expect(row.options.map((o) => o.key)).toEqual(["A", "B", "C", "D", "E"]);
    expect(row.options[0].text).toBe("Pola 1");
    expect(row.options[0].score).toBe(5);
    expect(row.options[1].text).toBe("");
    expect(row.options[4].text).toBe("Pola 5");
  });

  test("annotateBatchDuplicates detects case/whitespace duplicates, preserves database source, and clears stale batch flags", () => {
    const base = {
      category: "TWK" as const,
      subtopic: "Integritas",
      difficulty: "sedang" as const,
      stemSvg: null,
      stemImageUrl: null,
      options: [
        { key: "A" as const, text: "A", score: 5 },
        { key: "B" as const, text: "B", score: 0 },
        { key: "C" as const, text: "C", score: 0 },
        { key: "D" as const, text: "D", score: 0 },
        { key: "E" as const, text: "E", score: 0 },
      ],
      explanation: "OK",
      explanationSvg: null,
      errors: [],
      warnings: [],
      isValid: true,
    };

    expect(normalizeStemForDedupe("  Apa   Arti\nPancasila? ")).toBe(
      "apa arti pancasila?",
    );

    const rows = [
      {
        ...base,
        rowNumber: 1,
        stem: "Apa arti Pancasila?",
        duplicate: { source: "database" as const, existingQuestionId: "q-db-1" },
      },
      {
        ...base,
        rowNumber: 2,
        stem: "  apa   arti\nPANCASILA? ",
        duplicate: null,
      },
      {
        ...base,
        rowNumber: 3,
        stem: "APA ARTI PANCASILA?",
        duplicate: { source: "database" as const, existingQuestionId: "q-db-1" },
      },
      {
        ...base,
        rowNumber: 4,
        stem: "Pertanyaan unik yang sudah diubah",
        duplicate: { source: "batch" as const, firstRowNumber: 1 },
      },
    ];

    const annotated = annotateBatchDuplicates(rows);
    expect(annotated[0].duplicate).toEqual({
      source: "database",
      existingQuestionId: "q-db-1",
    });
    expect(annotated[1].duplicate).toEqual({
      source: "batch",
      firstRowNumber: 1,
    });
    expect(annotated[2].duplicate).toEqual({
      source: "database",
      existingQuestionId: "q-db-1",
    });
    expect(annotated[3].duplicate).toBeNull();
  });

  test("round-trips serializeQuestionsToCsv and serializeQuestionsToJson with LaTeX, commas, quotes, and multiline SVG", () => {
    const sample: ExportableQuestion[] = [
      {
        category: "TIU",
        subtopic: "Figural - Serial",
        difficulty: "sulit",
        stem: 'Hitung nilai $f(1, 2) = \\frac{3}{4}$, lalu perhatikan pola "utama":',
        stemSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" width="100" height="40">\n  <circle cx="20" cy="20" r="10" fill="currentColor" />\n  <rect x="50" y="10" width="20" height="20" fill="none" stroke="currentColor" />\n</svg>`,
        stemImageUrl: "https://cdn.example.com/gambar.png",
        options: [
          {
            key: "A",
            text: 'Opsi "pertama", nilai $1,5$',
            svg: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="3" /></svg>',
            score: 5,
          },
          { key: "B", text: "Opsi kedua", score: 0 },
          { key: "C", text: "Opsi ketiga", score: 0 },
          { key: "D", text: "Opsi keempat", score: 0 },
          { key: "E", text: "Opsi kelima", score: 0 },
        ],
        explanation: 'Jawaban benar A karena $1,5 > 1$ dan pola "seimbang".',
        explanationSvg: '<svg viewBox="0 0 20 20"><line x1="0" y1="0" x2="20" y2="20" stroke="currentColor" /></svg>',
      },
    ];

    const jsonStr = serializeQuestionsToJson(sample);
    const jsonParsed = parseQuestionsImportContent(jsonStr, "auto");
    expect(jsonParsed.parseError).toBeUndefined();
    expect(jsonParsed.detectedFormat).toBe("json");
    expect(jsonParsed.rows.length).toBe(1);
    expect(jsonParsed.rows[0].isValid).toBe(true);
    expect(jsonParsed.rows[0].stem).toBe(sample[0].stem);
    expect(jsonParsed.rows[0].stemSvg).toContain("<circle");
    expect(jsonParsed.rows[0].stemSvg).toContain("\n");
    expect(jsonParsed.rows[0].stemImageUrl).toBe(sample[0].stemImageUrl ?? null);
    expect(jsonParsed.rows[0].options[0].text).toBe(sample[0].options[0].text);
    expect(jsonParsed.rows[0].options[0].svg).toContain("<circle");
    expect(jsonParsed.rows[0].explanationSvg).toContain("<line");

    const csvStr = serializeQuestionsToCsv(sample);
    expect(csvStr.split("\n")[0]).toBe(
      "category,subtopic,difficulty,stem,stem_svg,stem_image_url,option_a,score_a,svg_a,option_b,score_b,svg_b,option_c,score_c,svg_c,option_d,score_d,svg_d,option_e,score_e,svg_e,explanation,explanation_svg",
    );
    const csvParsed = parseQuestionsImportContent(csvStr, "auto");
    expect(csvParsed.parseError).toBeUndefined();
    expect(csvParsed.detectedFormat).toBe("csv");
    expect(csvParsed.rows.length).toBe(1);
    expect(csvParsed.rows[0].isValid).toBe(true);
    expect(csvParsed.rows[0].stem).toBe(sample[0].stem);
    expect(csvParsed.rows[0].stemSvg).toContain("<circle");
    expect(csvParsed.rows[0].stemSvg).toContain("\n");
    expect(csvParsed.rows[0].stemImageUrl).toBe(sample[0].stemImageUrl ?? null);
    expect(csvParsed.rows[0].options[0].text).toBe(sample[0].options[0].text);
    expect(csvParsed.rows[0].options[0].svg).toContain("<circle");
    expect(csvParsed.rows[0].explanation).toBe(sample[0].explanation);
    expect(csvParsed.rows[0].explanationSvg).toContain("<line");
  });

  test("buildAiPromptTemplate produces valid Indonesian prompt with rules and SVG guidance", () => {
    const tiuJsonPrompt = buildAiPromptTemplate({
      category: "TIU",
      count: 10,
      subtopic: "Figural - Serial",
      difficulty: "sedang",
      format: "json",
      includeSvgFigural: true,
    });
    expect(tiuJsonPrompt).toContain("10 soal");
    expect(tiuJsonPrompt).toContain("Figural - Serial");
    expect(tiuJsonPrompt).toContain("skor `5`");
    expect(tiuJsonPrompt).toContain("1`, `2`, `3`, `4`, dan `5");
    expect(tiuJsonPrompt).toContain("currentColor");
    expect(tiuJsonPrompt).toContain("<script>");
    expect(tiuJsonPrompt).toContain("```json");

    const twkCsvPrompt = buildAiPromptTemplate({
      category: "TWK",
      count: 5,
      difficulty: "mudah",
      format: "csv",
      includeSvgFigural: false,
    });
    expect(twkCsvPrompt).toContain("5 soal");
    expect(twkCsvPrompt).toContain("Nasionalisme");
    expect(twkCsvPrompt).toContain("category,subtopic,difficulty,stem,stem_svg,stem_image_url");
    expect(twkCsvPrompt).toContain("```csv");
    expect(twkCsvPrompt).not.toContain("Panduan SVG Figural Aman");
  });
});
