import { eq, sql } from "drizzle-orm";
import { db } from "~/db";
import { examPackages, packageQuestions, questions } from "~/db/schema";
import {
  annotateBatchDuplicates,
  normalizeStemForDedupe,
  validateSingleQuestionInput,
  type ValidatedImportRow,
} from "./question-import-shared";

export * from "./question-import-shared";

/**
 * Mencocokkan stem soal terhadap Bank Soal di database, lalu menandai duplikat intra-batch.
 * Tanda duplikat "database" tidak akan tertimpa oleh duplikat "batch".
 */
export async function annotateDuplicatesWithDb(
  rows: ValidatedImportRow[],
): Promise<ValidatedImportRow[]> {
  if (rows.length === 0) return [];

  const existing = await db
    .select({ id: questions.id, stem: questions.stem })
    .from(questions);

  const stemToId = new Map<string, string>();
  for (const row of existing) {
    const normalized = normalizeStemForDedupe(row.stem);
    if (normalized && !stemToId.has(normalized)) {
      stemToId.set(normalized, row.id);
    }
  }

  const annotatedWithDb = rows.map((row) => {
    const normalized = normalizeStemForDedupe(row.stem);
    const existingQuestionId = normalized ? stemToId.get(normalized) : undefined;
    if (existingQuestionId) {
      return {
        ...row,
        duplicate: {
          source: "database" as const,
          existingQuestionId,
        },
      };
    }
    return {
      ...row,
      duplicate: null,
    };
  });

  return annotateBatchDuplicates(annotatedWithDb);
}

/**
 * Re-validasi dan re-sanitasi ulang seluruh baris di sisi server, simpan baris valid
 * dalam 1 transaksi Drizzle, dan opsional tautkan langsung ke paket tryout.
 */
export async function commitReviewedQuestions(params: {
  rows: unknown[];
  userId: string;
  isActive: boolean;
  targetPackageId?: string | null;
}): Promise<{
  insertedCount: number;
  skippedCount: number;
  packageId: string | null;
  packageTitle: string | null;
}> {
  const validated = params.rows.map((item, idx) =>
    validateSingleQuestionInput(item, idx + 1),
  );
  const validRows = validated.filter((r) => r.isValid);
  const skippedCount = validated.length - validRows.length;

  const cleanPackageId =
    params.targetPackageId &&
    params.targetPackageId.trim() !== "" &&
    params.targetPackageId.trim().toLowerCase() !== "none"
      ? params.targetPackageId.trim()
      : null;

  return db.transaction(async (tx) => {
    let packageId: string | null = null;
    let packageTitle: string | null = null;

    if (cleanPackageId) {
      const [pkg] = await tx
        .select({ id: examPackages.id, title: examPackages.title })
        .from(examPackages)
        .where(eq(examPackages.id, cleanPackageId))
        .limit(1);

      if (!pkg) {
        throw new Error(`Paket tryout dengan ID "${cleanPackageId}" tidak ditemukan.`);
      }
      packageId = pkg.id;
      packageTitle = pkg.title;
    }

    if (validRows.length === 0) {
      return {
        insertedCount: 0,
        skippedCount,
        packageId,
        packageTitle,
      };
    }

    const inserted = await tx
      .insert(questions)
      .values(
        validRows.map((row) => ({
          category: row.category,
          subtopic: row.subtopic,
          difficulty: row.difficulty,
          stem: row.stem,
          stemSvg: row.stemSvg,
          stemImageUrl: row.stemImageUrl,
          options: row.options,
          explanation: row.explanation,
          explanationSvg: row.explanationSvg,
          isActive: params.isActive,
          createdById: params.userId,
        })),
      )
      .returning({ id: questions.id });

    if (packageId && inserted.length > 0) {
      const [maxPosRow] = await tx
        .select({
          maxPos: sql<number>`coalesce(max(${packageQuestions.position}), 0)::int`,
        })
        .from(packageQuestions)
        .where(eq(packageQuestions.packageId, packageId));

      const startPos = Number(maxPosRow?.maxPos ?? 0);
      await tx.insert(packageQuestions).values(
        inserted.map((q, idx) => ({
          packageId,
          questionId: q.id,
          position: startPos + idx + 1,
        })),
      );
    }

    return {
      insertedCount: inserted.length,
      skippedCount,
      packageId,
      packageTitle,
    };
  });
}
