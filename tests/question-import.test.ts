import { describe, expect, test } from "bun:test";
import { parseCsvRfc4180, parseQuestionsImportContent } from "~/lib/question-import.server";

describe("question-import", () => {
  test("parses CSV template with LaTeX and SVG cleanly", async () => {
    const csv = await Bun.file("public/templates/contoh-import-soal.csv").text();
    const res = parseQuestionsImportContent(csv, "csv");
    expect(res.parseError).toBeUndefined();
    expect(res.rows.length).toBe(4);
    expect(res.rows.every((r) => r.isValid)).toBe(true);
  });

  test("parses JSON template cleanly", async () => {
    const json = await Bun.file("public/templates/contoh-import-soal.json").text();
    const res = parseQuestionsImportContent(json, "json");
    expect(res.parseError).toBeUndefined();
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
});
