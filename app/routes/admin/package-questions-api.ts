import { data } from "react-router";
import { and, asc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import type { Route } from "./+types/package-questions-api";
import { db } from "~/db";
import { packageQuestions, questions } from "~/db/schema";
import {
  autoPickSkdQuestions,
  QUESTION_CATEGORIES,
  type AutoPickSkdResult,
  type DifficultyPreference,
  type QuestionCategory,
  type QuestionDifficulty,
} from "~/lib/cpns-rules";

export interface QuestionSummary {
  id: string;
  category: QuestionCategory;
  subtopic: string;
  difficulty: QuestionDifficulty;
  stem: string;
  otherPackageCount: number;
}

export interface QuestionSearchResponse {
  items: QuestionSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type AutoPickApiResponse =
  | {
      ok: true;
      selectedQuestions: QuestionSummary[];
      result: AutoPickSkdResult;
    }
  | {
      ok: false;
      error: string;
    };

function isValidCategory(value: string): value is QuestionCategory {
  return (QUESTION_CATEGORIES as readonly string[]).includes(value);
}

function isValidDifficultyPreference(value: string): value is DifficultyPreference {
  return value === "balanced" || value === "mudah" || value === "sedang" || value === "sulit";
}

function parseIdArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string" && v.length > 0);
  } catch {
    return [];
  }
}

function parseQuotas(
  raw: FormDataEntryValue | null,
): Partial<Record<QuestionCategory, number>> | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const record = parsed as Record<string, unknown>;
    const result: Partial<Record<QuestionCategory, number>> = {};
    for (const cat of QUESTION_CATEGORIES) {
      const value = record[cat];
      if (value === undefined || value === null || value === "") continue;
      const num = Number(value);
      if (Number.isFinite(num)) {
        result[cat] = Math.max(0, Math.floor(num));
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  } catch {
    return undefined;
  }
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const packageId = (url.searchParams.get("packageId") ?? "").trim();
  const rawCategory = (url.searchParams.get("category") ?? "ALL").trim();
  const subtopic = (url.searchParams.get("subtopic") ?? "ALL").trim();
  const q = (url.searchParams.get("q") ?? "").trim();
  const rawPage = Number(url.searchParams.get("page") ?? "1");
  const rawPageSize = Number(url.searchParams.get("pageSize") ?? "25");

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(50, Math.floor(rawPageSize))
      : 25;

  const conditions = [eq(questions.isActive, true)];
  if (isValidCategory(rawCategory)) {
    conditions.push(eq(questions.category, rawCategory));
  }
  if (subtopic && subtopic !== "ALL") {
    conditions.push(eq(questions.subtopic, subtopic));
  }
  if (q) {
    conditions.push(
      or(ilike(questions.stem, `%${q}%`), ilike(questions.subtopic, `%${q}%`))!,
    );
  }

  const whereClause = and(...conditions);

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(questions)
      .where(whereClause),
    db
      .select({
        id: questions.id,
        category: questions.category,
        subtopic: questions.subtopic,
        difficulty: questions.difficulty,
        stem: questions.stem,
      })
      .from(questions)
      .where(whereClause)
      .orderBy(asc(questions.category), asc(questions.subtopic), asc(questions.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);

  const total = countRows[0]?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const usageMap = new Map<string, number>();
  if (rows.length > 0) {
    const rowIds = rows.map((r) => r.id);
    const usageWhere = packageId
      ? and(inArray(packageQuestions.questionId, rowIds), ne(packageQuestions.packageId, packageId))
      : inArray(packageQuestions.questionId, rowIds);

    const usageRows = await db
      .select({
        questionId: packageQuestions.questionId,
        usageCount: sql<number>`count(*)::int`,
      })
      .from(packageQuestions)
      .where(usageWhere)
      .groupBy(packageQuestions.questionId);

    for (const row of usageRows) {
      usageMap.set(row.questionId, row.usageCount);
    }
  }

  const items: QuestionSummary[] = rows.map((r) => ({
    ...r,
    otherPackageCount: usageMap.get(r.id) ?? 0,
  }));

  return data<QuestionSearchResponse>({
    items,
    total,
    page,
    pageSize,
    totalPages,
  });
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const mode = String(formData.get("mode") ?? "all");
  const rawCategory = String(formData.get("category") ?? "").trim();
  const packageId = String(formData.get("packageId") ?? "").trim();
  const avoidUsed = formData.get("avoidUsed") === "true";
  const rawDiff = String(formData.get("difficultyPref") ?? "balanced");
  const difficultyPreference: DifficultyPreference = isValidDifficultyPreference(rawDiff)
    ? rawDiff
    : "balanced";
  const existingSelectedIds = parseIdArray(String(formData.get("existingSelectedIds") ?? "[]"));
  const quotas = parseQuotas(formData.get("quotas"));

  if (
    mode !== "all" &&
    mode !== "fill_missing" &&
    mode !== "fill_category" &&
    mode !== "regenerate_category"
  ) {
    return data<AutoPickApiResponse>({ ok: false, error: "Mode auto-pick tidak valid." }, { status: 400 });
  }

  if ((mode === "fill_category" || mode === "regenerate_category") && !isValidCategory(rawCategory)) {
    return data<AutoPickApiResponse>({ ok: false, error: "Kategori tidak valid." }, { status: 400 });
  }

  const [candidates, usageRows] = await Promise.all([
    db
      .select({
        id: questions.id,
        category: questions.category,
        subtopic: questions.subtopic,
        difficulty: questions.difficulty,
      })
      .from(questions)
      .where(eq(questions.isActive, true)),
    db
      .select({
        questionId: packageQuestions.questionId,
        usageCount: sql<number>`count(*)::int`,
      })
      .from(packageQuestions)
      .where(packageId ? ne(packageQuestions.packageId, packageId) : undefined)
      .groupBy(packageQuestions.questionId),
  ]);

  const usageMap = new Map<string, number>();
  for (const row of usageRows) {
    usageMap.set(row.questionId, row.usageCount);
  }

  const pool = candidates.map((q) => ({
    ...q,
    otherPackageCount: usageMap.get(q.id) ?? 0,
  }));

  const categoryById = new Map<string, QuestionCategory>();
  for (const q of candidates) {
    categoryById.set(q.id, q.category);
  }

  let effectiveExistingIds: string[] = [];
  let targetCategories: readonly QuestionCategory[] = QUESTION_CATEGORIES;

  if (mode === "all") {
    effectiveExistingIds = [];
    targetCategories = QUESTION_CATEGORIES;
  } else if (mode === "fill_missing") {
    effectiveExistingIds = existingSelectedIds;
    targetCategories = QUESTION_CATEGORIES;
  } else if (mode === "fill_category") {
    effectiveExistingIds = existingSelectedIds;
    targetCategories = [rawCategory as QuestionCategory];
  } else if (mode === "regenerate_category") {
    const targetCat = rawCategory as QuestionCategory;
    effectiveExistingIds = existingSelectedIds.filter((id) => categoryById.get(id) !== targetCat);
    targetCategories = [targetCat];
  }

  const result = autoPickSkdQuestions({
    pool,
    existingSelectedIds: effectiveExistingIds,
    categories: targetCategories,
    avoidUsedInOtherPackages: avoidUsed,
    difficultyPreference,
    quotas,
  });

  let selectedQuestions: QuestionSummary[] = [];
  if (result.selectedIds.length > 0) {
    const selectedRows = await db
      .select({
        id: questions.id,
        category: questions.category,
        subtopic: questions.subtopic,
        difficulty: questions.difficulty,
        stem: questions.stem,
      })
      .from(questions)
      .where(inArray(questions.id, result.selectedIds));

    const rowMap = new Map(selectedRows.map((r) => [r.id, r]));
    selectedQuestions = result.selectedIds
      .map((id) => rowMap.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => ({
        ...r,
        otherPackageCount: usageMap.get(r.id) ?? 0,
      }));
  }

  return data<AutoPickApiResponse>({
    ok: true,
    selectedQuestions,
    result,
  });
}
