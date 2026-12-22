CREATE TYPE "attempt_status" AS ENUM('in_progress', 'submitted', 'expired');--> statement-breakpoint
CREATE TYPE "exam_mode" AS ENUM('tryout_skd', 'practice');--> statement-breakpoint
CREATE TYPE "package_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "question_category" AS ENUM('TWK', 'TIU', 'TKP');--> statement-breakpoint
CREATE TYPE "question_difficulty" AS ENUM('mudah', 'sedang', 'sulit');--> statement-breakpoint
CREATE TYPE "reveal_policy" AS ENUM('after_submit', 'after_period_end');--> statement-breakpoint
CREATE TYPE "user_role" AS ENUM('participant', 'admin');--> statement-breakpoint
CREATE TABLE "attempt_answers" (
	"attempt_id" text,
	"question_id" text,
	"selected_option_key" text,
	"is_doubtful" boolean DEFAULT false NOT NULL,
	"earned_score" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attempt_answers_pkey" PRIMARY KEY("attempt_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "exam_attempts" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"package_id" text,
	"mode" "exam_mode" NOT NULL,
	"title" text NOT NULL,
	"status" "attempt_status" DEFAULT 'in_progress'::"attempt_status" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"cutoff_truncated" boolean DEFAULT false NOT NULL,
	"twk_passing_grade" integer DEFAULT 65 NOT NULL,
	"tiu_passing_grade" integer DEFAULT 80 NOT NULL,
	"tkp_passing_grade" integer DEFAULT 166 NOT NULL,
	"enable_anti_cheat" boolean DEFAULT true NOT NULL,
	"max_tab_switches" integer DEFAULT 5 NOT NULL,
	"question_snapshot" jsonb NOT NULL,
	"twk_score" integer DEFAULT 0 NOT NULL,
	"tiu_score" integer DEFAULT 0 NOT NULL,
	"tkp_score" integer DEFAULT 0 NOT NULL,
	"total_score" integer DEFAULT 0 NOT NULL,
	"passed_all" boolean DEFAULT false NOT NULL,
	"tab_switch_count" integer DEFAULT 0 NOT NULL,
	"flagged_cheat" boolean DEFAULT false NOT NULL,
	"anti_cheat_events" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exam_packages" (
	"id" text PRIMARY KEY,
	"slug" text NOT NULL UNIQUE,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"mode" "exam_mode" DEFAULT 'tryout_skd'::"exam_mode" NOT NULL,
	"status" "package_status" DEFAULT 'draft'::"package_status" NOT NULL,
	"duration_minutes" integer DEFAULT 100 NOT NULL,
	"twk_passing_grade" integer DEFAULT 65 NOT NULL,
	"tiu_passing_grade" integer DEFAULT 80 NOT NULL,
	"tkp_passing_grade" integer DEFAULT 166 NOT NULL,
	"available_from" timestamp with time zone,
	"available_until" timestamp with time zone,
	"enforce_hard_cutoff" boolean DEFAULT true NOT NULL,
	"shuffle_questions" boolean DEFAULT true NOT NULL,
	"shuffle_options" boolean DEFAULT true NOT NULL,
	"enable_anti_cheat" boolean DEFAULT true NOT NULL,
	"max_tab_switches" integer DEFAULT 5 NOT NULL,
	"reveal_explanation_policy" "reveal_policy" DEFAULT 'after_submit'::"reveal_policy" NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "package_questions" (
	"package_id" text,
	"question_id" text,
	"position" integer NOT NULL,
	CONSTRAINT "package_questions_pkey" PRIMARY KEY("package_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"id" text PRIMARY KEY,
	"category" "question_category" NOT NULL,
	"subtopic" text NOT NULL,
	"difficulty" "question_difficulty" DEFAULT 'sedang'::"question_difficulty" NOT NULL,
	"stem" text NOT NULL,
	"stem_svg" text,
	"stem_image_url" text,
	"options" jsonb NOT NULL,
	"explanation" text NOT NULL,
	"explanation_svg" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"google_id" text UNIQUE,
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"avatar_url" text,
	"role" "user_role" DEFAULT 'participant'::"user_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "attempt_answers_attempt_idx" ON "attempt_answers" ("attempt_id");--> statement-breakpoint
CREATE INDEX "exam_attempts_user_pkg_status_idx" ON "exam_attempts" ("user_id","package_id","status");--> statement-breakpoint
CREATE INDEX "exam_attempts_user_created_idx" ON "exam_attempts" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "exam_attempts_leaderboard_idx" ON "exam_attempts" ("package_id","status","passed_all","total_score","tkp_score","tiu_score","twk_score","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "exam_attempts_one_tryout_per_user_idx" ON "exam_attempts" ("user_id","package_id") WHERE "mode" = 'tryout_skd' AND "package_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "exam_packages_slug_idx" ON "exam_packages" ("slug");--> statement-breakpoint
CREATE INDEX "exam_packages_status_window_idx" ON "exam_packages" ("status","available_from","available_until");--> statement-breakpoint
CREATE INDEX "package_questions_package_pos_idx" ON "package_questions" ("package_id","position");--> statement-breakpoint
CREATE INDEX "questions_category_subtopic_active_idx" ON "questions" ("category","subtopic","is_active");--> statement-breakpoint
CREATE INDEX "questions_active_created_idx" ON "questions" ("is_active","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_idx" ON "sessions" ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_expires_idx" ON "sessions" ("user_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" ("email");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" ("role");--> statement-breakpoint
ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_attempt_id_exam_attempts_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "exam_attempts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_question_id_questions_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_package_id_exam_packages_id_fkey" FOREIGN KEY ("package_id") REFERENCES "exam_packages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "exam_packages" ADD CONSTRAINT "exam_packages_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "package_questions" ADD CONSTRAINT "package_questions_package_id_exam_packages_id_fkey" FOREIGN KEY ("package_id") REFERENCES "exam_packages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "package_questions" ADD CONSTRAINT "package_questions_question_id_questions_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;