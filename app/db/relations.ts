import { defineRelations } from "drizzle-orm";
import * as schema from "./schema";

/**
 * Relational Queries v2 (RQBv2) — Drizzle ORM 1.0.0-rc.6
 */
export const relations = defineRelations(schema, (r) => ({
  users: {
    sessions: r.many.sessions({
      from: r.users.id,
      to: r.sessions.userId,
    }),
    attempts: r.many.examAttempts({
      from: r.users.id,
      to: r.examAttempts.userId,
    }),
    createdQuestions: r.many.questions({
      from: r.users.id,
      to: r.questions.createdById,
    }),
    createdPackages: r.many.examPackages({
      from: r.users.id,
      to: r.examPackages.createdById,
    }),
  },
  sessions: {
    user: r.one.users({
      from: r.sessions.userId,
      to: r.users.id,
      optional: false,
    }),
  },
  questions: {
    createdBy: r.one.users({
      from: r.questions.createdById,
      to: r.users.id,
    }),
    packageLinks: r.many.packageQuestions({
      from: r.questions.id,
      to: r.packageQuestions.questionId,
    }),
    answers: r.many.attemptAnswers({
      from: r.questions.id,
      to: r.attemptAnswers.questionId,
    }),
  },
  examPackages: {
    createdBy: r.one.users({
      from: r.examPackages.createdById,
      to: r.users.id,
    }),
    packageQuestions: r.many.packageQuestions({
      from: r.examPackages.id,
      to: r.packageQuestions.packageId,
    }),
    attempts: r.many.examAttempts({
      from: r.examPackages.id,
      to: r.examAttempts.packageId,
    }),
  },
  packageQuestions: {
    package: r.one.examPackages({
      from: r.packageQuestions.packageId,
      to: r.examPackages.id,
      optional: false,
    }),
    question: r.one.questions({
      from: r.packageQuestions.questionId,
      to: r.questions.id,
      optional: false,
    }),
  },
  examAttempts: {
    user: r.one.users({
      from: r.examAttempts.userId,
      to: r.users.id,
      optional: false,
    }),
    package: r.one.examPackages({
      from: r.examAttempts.packageId,
      to: r.examPackages.id,
    }),
    answers: r.many.attemptAnswers({
      from: r.examAttempts.id,
      to: r.attemptAnswers.attemptId,
    }),
  },
  attemptAnswers: {
    attempt: r.one.examAttempts({
      from: r.attemptAnswers.attemptId,
      to: r.examAttempts.id,
      optional: false,
    }),
    question: r.one.questions({
      from: r.attemptAnswers.questionId,
      to: r.questions.id,
      optional: false,
    }),
  },
}));
