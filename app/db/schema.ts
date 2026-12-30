import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { OptionKey } from "~/lib/cpns-rules";

export const userRoleEnum = pgEnum("user_role", ["participant", "admin"]);
export const questionCategoryEnum = pgEnum("question_category", ["TWK", "TIU", "TKP"]);
export const questionDifficultyEnum = pgEnum("question_difficulty", ["mudah", "sedang", "sulit"]);
export const examModeEnum = pgEnum("exam_mode", ["tryout_skd", "practice"]);
export const packageStatusEnum = pgEnum("package_status", ["draft", "published", "archived"]);
export const attemptStatusEnum = pgEnum("attempt_status", ["in_progress", "submitted", "expired"]);
export const revealPolicyEnum = pgEnum("reveal_policy", ["after_submit", "after_period_end"]);

export type QuestionOption = {
  key: OptionKey;
  text: string;
  svg?: string | null;
  imageUrl?: string | null;
  score: number;
};

export type AttemptQuestionSlot = {
  questionId: string;
  order: number;
  optionOrder: OptionKey[];
};

export type AntiCheatEvent = {
  type: "visibility_hidden" | "window_blur" | "fullscreen_exit" | "copy_attempt";
  at: string;
};

const uuidV7 = () => Bun.randomUUIDv7();

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey().$defaultFn(uuidV7),
    googleId: text("google_id").unique(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    avatarUrl: text("avatar_url"),
    role: userRoleEnum("role").default("participant").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    uniqueIndex("users_email_idx").on(t.email),
    index("users_role_idx").on(t.role),
    index("users_created_at_id_idx").on(t.createdAt, t.id),
    index("users_role_created_at_id_idx").on(t.role, t.createdAt, t.id),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey().$defaultFn(uuidV7),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("sessions_token_hash_idx").on(t.tokenHash),
    index("sessions_user_expires_idx").on(t.userId, t.expiresAt),
  ],
);

export const questions = pgTable(
  "questions",
  {
    id: text("id").primaryKey().$defaultFn(uuidV7),
    category: questionCategoryEnum("category").notNull(),
    subtopic: text("subtopic").notNull(),
    difficulty: questionDifficultyEnum("difficulty").default("sedang").notNull(),
    stem: text("stem").notNull(),
    stemSvg: text("stem_svg"),
    stemImageUrl: text("stem_image_url"),
    options: jsonb("options").$type<QuestionOption[]>().notNull(),
    explanation: text("explanation").notNull(),
    explanationSvg: text("explanation_svg"),
    isActive: boolean("is_active").default(true).notNull(),
    createdById: text("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index("questions_category_subtopic_active_idx").on(
      t.category,
      t.subtopic,
      t.isActive,
    ),
    index("questions_active_created_idx").on(t.isActive, t.createdAt),
  ],
);

export const examPackages = pgTable(
  "exam_packages",
  {
    id: text("id").primaryKey().$defaultFn(uuidV7),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    mode: examModeEnum("mode").default("tryout_skd").notNull(),
    status: packageStatusEnum("status").default("draft").notNull(),
    durationMinutes: integer("duration_minutes").default(100).notNull(),
    twkPassingGrade: integer("twk_passing_grade").default(65).notNull(),
    tiuPassingGrade: integer("tiu_passing_grade").default(80).notNull(),
    tkpPassingGrade: integer("tkp_passing_grade").default(166).notNull(),
    availableFrom: timestamp("available_from", { withTimezone: true }),
    availableUntil: timestamp("available_until", { withTimezone: true }),
    enforceHardCutoff: boolean("enforce_hard_cutoff").default(true).notNull(),
    shuffleQuestions: boolean("shuffle_questions").default(true).notNull(),
    shuffleOptions: boolean("shuffle_options").default(true).notNull(),
    enableAntiCheat: boolean("enable_anti_cheat").default(true).notNull(),
    maxTabSwitches: integer("max_tab_switches").default(5).notNull(),
    revealExplanationPolicy: revealPolicyEnum("reveal_explanation_policy")
      .default("after_submit")
      .notNull(),
    createdById: text("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    uniqueIndex("exam_packages_slug_idx").on(t.slug),
    index("exam_packages_status_window_idx").on(
      t.status,
      t.availableFrom,
      t.availableUntil,
    ),
    index("exam_packages_mode_status_window_idx").on(
      t.mode,
      t.status,
      t.availableFrom,
      t.availableUntil,
    ),
  ],
);

export const packageQuestions = pgTable(
  "package_questions",
  {
    packageId: text("package_id")
      .notNull()
      .references(() => examPackages.id, { onDelete: "cascade" }),
    questionId: text("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.packageId, t.questionId] }),
    index("package_questions_package_pos_idx").on(t.packageId, t.position),
  ],
);

export const examAttempts = pgTable(
  "exam_attempts",
  {
    id: text("id").primaryKey().$defaultFn(uuidV7),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    packageId: text("package_id").references(() => examPackages.id, {
      onDelete: "set null",
    }),
    mode: examModeEnum("mode").notNull(),
    title: text("title").notNull(),
    status: attemptStatusEnum("status").default("in_progress").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    cutoffTruncated: boolean("cutoff_truncated").default(false).notNull(),
    twkPassingGrade: integer("twk_passing_grade").default(65).notNull(),
    tiuPassingGrade: integer("tiu_passing_grade").default(80).notNull(),
    tkpPassingGrade: integer("tkp_passing_grade").default(166).notNull(),
    enableAntiCheat: boolean("enable_anti_cheat").default(true).notNull(),
    maxTabSwitches: integer("max_tab_switches").default(5).notNull(),
    questionSnapshot: jsonb("question_snapshot")
      .$type<AttemptQuestionSlot[]>()
      .notNull(),
    twkScore: integer("twk_score").default(0).notNull(),
    tiuScore: integer("tiu_score").default(0).notNull(),
    tkpScore: integer("tkp_score").default(0).notNull(),
    totalScore: integer("total_score").default(0).notNull(),
    passedAll: boolean("passed_all").default(false).notNull(),
    tabSwitchCount: integer("tab_switch_count").default(0).notNull(),
    flaggedCheat: boolean("flagged_cheat").default(false).notNull(),
    antiCheatEvents: jsonb("anti_cheat_events")
      .$type<AntiCheatEvent[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("exam_attempts_user_pkg_status_idx").on(t.userId, t.packageId, t.status),
    index("exam_attempts_user_created_idx").on(t.userId, t.createdAt),
    index("exam_attempts_leaderboard_idx").on(
      t.packageId,
      t.status,
      t.passedAll,
      t.totalScore,
      t.tkpScore,
      t.tiuScore,
      t.twkScore,
      t.submittedAt,
    ),
    // Aturan bisnis: 1 peserta hanya boleh mengerjakan 1x per paket Tryout SKD (leaderboard)
    uniqueIndex("exam_attempts_one_tryout_per_user_idx")
      .on(t.userId, t.packageId)
      .where(sql`${t.mode} = 'tryout_skd' AND ${t.packageId} IS NOT NULL`),
  ],
);

export const attemptAnswers = pgTable(
  "attempt_answers",
  {
    attemptId: text("attempt_id")
      .notNull()
      .references(() => examAttempts.id, { onDelete: "cascade" }),
    questionId: text("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    selectedOptionKey: text("selected_option_key").$type<OptionKey | null>(),
    isDoubtful: boolean("is_doubtful").default(false).notNull(),
    earnedScore: integer("earned_score"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.attemptId, t.questionId] }),
    index("attempt_answers_attempt_idx").on(t.attemptId),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Question = typeof questions.$inferSelect;
export type NewQuestion = typeof questions.$inferInsert;
export type ExamPackage = typeof examPackages.$inferSelect;
export type NewExamPackage = typeof examPackages.$inferInsert;
export type ExamAttempt = typeof examAttempts.$inferSelect;
export type AttemptAnswer = typeof attemptAnswers.$inferSelect;
