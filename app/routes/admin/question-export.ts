import { data } from "react-router";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import type { Route } from "./+types/question-export";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { questions } from "~/db/schema";
import {
  serializeQuestionsToCsv,
  serializeQuestionsToJson,
} from "~/lib/question-import.server";
import type { QuestionCategory } from "~/lib/cpns-rules";

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = context.get(userContext);
  if (!user || user.role !== "admin") {
    throw data("Akses ditolak.", { status: 403 });
  }

  const url = new URL(request.url);
  const rawFormat = url.searchParams.get("format");
  const format: "csv" | "json" = rawFormat === "csv" ? "csv" : "json";
  const rawCategory = (url.searchParams.get("category") ?? "").toUpperCase();
  const validCategory: QuestionCategory | null =
    rawCategory === "TWK" || rawCategory === "TIU" || rawCategory === "TKP"
      ? rawCategory
      : null;
  const q = (url.searchParams.get("q") ?? "").trim();

  const conditions = [];
  if (validCategory) {
    conditions.push(eq(questions.category, validCategory));
  }
  if (q) {
    conditions.push(
      or(ilike(questions.stem, `%${q}%`), ilike(questions.subtopic, `%${q}%`)),
    );
  }

  const rows = await db
    .select({
      category: questions.category,
      subtopic: questions.subtopic,
      difficulty: questions.difficulty,
      stem: questions.stem,
      stemSvg: questions.stemSvg,
      stemImageUrl: questions.stemImageUrl,
      options: questions.options,
      explanation: questions.explanation,
      explanationSvg: questions.explanationSvg,
    })
    .from(questions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(questions.createdAt));

  const body =
    format === "csv"
      ? serializeQuestionsToCsv(rows)
      : serializeQuestionsToJson(rows);

  const slug = validCategory ? validCategory.toLowerCase() : "semua";

  return new Response(body, {
    headers: {
      "Content-Type":
        format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="bank-soal-cpns-${slug}.${format}"`,
      "Cache-Control": "no-store",
    },
  });
}
