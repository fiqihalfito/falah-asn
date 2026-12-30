import {
  type RouteConfig,
  index,
  layout,
  prefix,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("robots.txt", "routes/robots.txt.ts"),
  route("sitemap.xml", "routes/sitemap.xml.ts"),
  route("login", "routes/auth/login.tsx"),
  route("auth/google", "routes/auth/google.tsx"),
  route("auth/google/callback", "routes/auth/google-callback.tsx"),
  route("auth/dev-login", "routes/auth/dev-login.tsx"),
  route("logout", "routes/auth/logout.tsx"),

  // Aplikasi Peserta (terproteksi auth middleware)
  layout("routes/app/layout.tsx", [
    route("dashboard", "routes/app/dashboard.tsx"),
    route("tryouts", "routes/app/tryouts.tsx"),
    route("tryouts/:slug", "routes/app/tryout-detail.tsx"),
    route("tryouts/:slug/leaderboard", "routes/app/tryout-leaderboard.tsx"),
    route("practice", "routes/app/practice.tsx"),
    route("practice/:slug", "routes/app/practice-detail.tsx"),
    route("history", "routes/app/history.tsx"),
    route("results/:attemptId", "routes/app/result-detail.tsx"),
  ]),

  // Exam Runner terisolasi tanpa distraksi
  route("exam/:attemptId", "routes/exam/run.tsx"),

  // Panel Administrator (terproteksi admin middleware)
  ...prefix("admin", [
    layout("routes/admin/layout.tsx", [
      index("routes/admin/index.tsx"),
      route("questions", "routes/admin/questions.tsx"),
      route("questions/export", "routes/admin/question-export.ts"),
      route("questions/:id/edit", "routes/admin/question-editor.tsx", {
        id: "admin-question-edit",
      }),
      route("questions/import", "routes/admin/question-import.tsx"),
      route("packages", "routes/admin/packages.tsx"),
      route("packages/questions-api", "routes/admin/package-questions-api.ts"),
      route("packages/new", "routes/admin/package-editor.tsx", {
        id: "admin-package-new",
      }),
      route("packages/:id/edit", "routes/admin/package-editor.tsx", {
        id: "admin-package-edit",
      }),
      route("packages/:id/monitoring", "routes/admin/package-monitoring.tsx"),
      route("users", "routes/admin/users.tsx"),
    ]),
  ]),
] satisfies RouteConfig;
