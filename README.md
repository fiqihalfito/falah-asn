# Falah ASN — Platform Ujian & Tryout CPNS (CAT BKN)

Platform tryout dan latihan ujian **SKD CPNS** multi-user yang dirancang mengikuti regulasi terbaru (**KepmenPANRB**) dengan pengalaman ujian yang tenang, responsif, dan tahan gangguan jaringan (*server-synced timer*, auto-save tanpa reload penuh, serta dukungan rumus **LaTeX** dan soal figural **SVG**).

Seluruh komunikasi berjalan dengan pola **Request/Response bawaan React Router v8** (`loader`, `action`, dan `useFetcher` tanpa revalidasi ulang untuk auto-save & log anti-cheat), dijalankan penuh di atas runtime **Bun** tanpa ketergantungan API `node:*` di kode aplikasi.

---

## Daftar Isi

- [Fitur Utama](#fitur-utama)
- [Tech Stack](#tech-stack)
- [Regulasi SKD CPNS](#regulasi-skd-cpns)
- [Menjalankan di Lokal](#menjalankan-di-lokal)
- [Konfigurasi Environment Variable](#konfigurasi-environment-variable)
- [Data & Akun Seed Demo](#data--akun-seed-demo)
- [Perintah NPM / Bun](#perintah-npm--bun)
- [Struktur Proyek & Rute](#struktur-proyek--rute)
- [Keamanan, Timer, & Anti-Cheat](#keamanan-timer--anti-cheat)
- [Pengujian](#pengujian)
- [Deployment Produksi (Docker)](#deployment-produksi-docker)

---

## Fitur Utama

### Peserta
- **Autentikasi Google OAuth 2.0 + PKCE (`S256`)** berbasis sesi cookie & tabel `sessions` ter-hash SHA-256, ditambah **Dev Quick Login** khusus lingkungan development lokal.
- **Dashboard Performa:** Banner lanjutkan sesi aktif (`in_progress`), metrik ringkas, daftar tryout yang sedang dibuka, dan grafik tren skor TWK/TIU/TKP (Recharts).
- **Tryout SKD (Leaderboard):** 1× pengerjaan per peserta per paket (dijaga di service dan unique partial index PostgreSQL) dengan paket soal seragam agar peringkat adil.
- **Latihan Kustom:** Pilih kategori (`TWK`, `TIU`, `TKP`, atau campuran), subtopik, jumlah soal, dan durasi — dapat diulang berkali-kali dengan soal acak dari bank soal.
- **Exam Runner Terisolasi (`/exam/:attemptId`):**
  - Top bar sticky dengan badge subtes aktif, timer digital `tabular-nums` (sinkron dengan waktu server), indikator status auto-save, kontrol ukuran teks (`A-` / `A` / `A+`), mode terang/gelap/sistem tanpa FOUC, fullscreen opsional di desktop, dan panduan shortcut keyboard (`A–E`/`1–5`, `←`/`→`, `R`).
  - Panel navigasi soal 5 kolom dengan filter subtes, `Belum Dijawab`, dan `Ragu-ragu` (tampil sebagai `Sheet` di mobile).
  - Resiliensi refresh, tutup tab, dan koneksi putus dengan antrean sinkronisasi ringan.
- **Hasil, Pembahasan, & Leaderboard:** Evaluasi lulus/belum lulus *passing grade* (Umum + pembanding Khusus), analisis per subtopik, pembahasan interaktif dengan bobot tiap opsi (khusus TKP menampilkan poin `1–5`), kebijakan pembukaan pembahasan per paket (`after_submit` / `after_period_end`), dan leaderboard resmi sesuai urutan *tie-breaker* BKN.

### Administrator (`/admin`)
- **Ringkasan Panel:** Statistik bank soal, paket tryout, peserta, dan penanda anti-cheat.
- **CRUD Bank Soal Split-Pane:** Input Markdown/LaTeX & kode SVG di sisi kiri dengan **Live Preview** di sisi kanan, serta validasi otomatis bobot `TWK`/`TIU` (+5/0) dan `TKP` (skala unik `1–5`).
- **Import Massal CSV & JSON:** Parser CSV RFC-4180 TypeScript murni (mendukung sel multi-baris SVG & rumus LaTeX), template siap pakai di `public/templates/`, pratinjau *dry-run* per baris valid/error, dan *bulk insert* transaksional.
- **Builder Paket Tryout:** Atur jadwal *window* (`availableFrom`–`availableUntil`), `enforceHardCutoff`, ambang batas dinamis, pengacakan soal/opsi, kebijakan pembahasan, anti-cheat, serta pemilih soal per kategori.
- **Monitoring Paket:** Pantau hasil peserta, durasi pengerjaan, status `flaggedCheat`, dan log perpindahan tab.

---

## Tech Stack

| Lapisan | Teknologi |
| --- | --- |
| **Framework** | React Router v8.5.5 (Framework Mode, SSR) + React 19 + TypeScript + Vite 8 |
| **Runtime** | **Bun** (`bun:sql`, `Bun.randomUUIDv7()`, `Bun.CryptoHasher`, Web Crypto API, global `fetch`) |
| **Database** | PostgreSQL 18 + **Drizzle ORM 1.0.0-rc.6** (`drizzle-orm/bun-sql`, `defineRelations`) |
| **UI & Styling** | Tailwind CSS v4 + **shadcn/ui** (`base-nova` / `@base-ui/react`), `lucide-react`, `Geist Variable`, tema OKLCH *Civic Emerald/Teal & Slate* |
| **Konten & Visual** | `katex` (LaTeX), `dompurify` (fallback sanitasi SVG), `recharts` (grafik skor) |
| **Testing** | `bun test` (`bun:test`) |

```mermaid
flowchart LR
    Browser["Browser Peserta / Admin (React 19 + Base UI)"]
    RR["React Router v8 SSR (Bun Runtime)"]
    MW["Route Middleware (Auth & RBAC Context)"]
    OAuth["Google OAuth 2.0 + PKCE"]
    PG[("PostgreSQL 18 via bun:sql + Drizzle v1")]

    Browser -->|"GET SSR / .data"| RR
    Browser -->|"POST useFetcher (auto-save / anti-cheat)"| RR
    Browser -->|"POST Form (start / submit / CRUD)"| RR
    RR --> MW
    MW --> PG
    RR -->|"OAuth Redirect & Token Exchange"| OAuth
```

---

## Regulasi SKD CPNS

Struktur bawaan paket Tryout SKD mengikuti standar **KepmenPANRB** dan disimpan dinamis per paket di database (`exam_packages`) agar mudah disesuaikan:

| Subtes | Jumlah Soal | Bobot Nilai | Skor Maksimal | Passing Grade (Umum) | Subtopik |
| --- | --- | --- | --- | --- | --- |
| **TWK** | 30 | Benar +5, Salah/Kosong 0 | 150 | **65** | Nasionalisme, Integritas, Bela Negara, Pilar Negara, Bahasa Negara |
| **TIU** | 35 | Benar +5, Salah/Kosong 0 | 175 | **80** | Verbal (Analogi, Silogisme, Analitis), Numerik (Berhitung, Deret, Perbandingan, Cerita — **LaTeX**), Figural (Analogi, Ketidaksamaan, Serial — **SVG**) |
| **TKP** | 45 | Skala bertingkat 1–5, Kosong 0 | 225 | **166** | Pelayanan Publik, Jejaring Kerja, Sosial Budaya, TIK, Profesionalisme, Anti Radikalisme |
| **Total** | **110** | — | **550** | **Lulus ketiga subtes** | Durasi standar **100 menit** |

- **Referensi Kebutuhan Khusus** (ditampilkan sebagai pembanding di halaman hasil):
  - **Cumlaude / Diaspora:** Kumulatif ≥ 311 dan TIU ≥ 85
  - **Disabilitas / Putra-Putri Papua:** Kumulatif ≥ 286 dan TIU ≥ 60
- **Urutan Tie-Breaker Leaderboard:** Lulus Passing Grade → Total Skor → TKP → TIU → TWK → Waktu Selesai Lebih Cepat.

---

## Menjalankan di Lokal

### Prasyarat
- [Bun](https://bun.sh/) terpasang di mesin lokal
- Docker / Podman untuk menjalankan PostgreSQL 18 dari `compose.yaml`

### Langkah Instalasi

```bash
# 1. Salin konfigurasi environment
cp .env.example .env

# 2. Jalankan PostgreSQL 18 (port host default: 5402)
docker compose up -d

# 3. Pasang dependensi
bun install

# 4. Jalankan migrasi database
bun run db:migrate

# 5. Isi data seed demo (idempoten)
bun run db:seed

# 6. Jalankan server development
bun run dev
```

Aplikasi akan berjalan di `http://localhost:5173`.

---

## Konfigurasi Environment Variable

Lihat [.env.example](./.env.example):

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `DATABASE_URL` | Ya | `postgres://fiqih:fiqih@localhost:5402/falah_asn` | Koneksi PostgreSQL 18 |
| `SESSION_SECRET` | Ya (prod) | Fallback dev | Secret penandatanganan sesi (minimal 16 karakter di production) |
| `APP_URL` | Ya | `http://localhost:5173` | URL dasar aplikasi (untuk callback Google OAuth) |
| `GOOGLE_CLIENT_ID` | Prod | *(kosong)* | Client ID Google OAuth 2.0 |
| `GOOGLE_CLIENT_SECRET` | Prod | *(kosong)* | Client Secret Google OAuth 2.0 |
| `ADMIN_EMAILS` | Opsional | `admin@falah-asn.local` | Daftar email admin dipisahkan koma |
| `ENABLE_DEV_AUTH` | Opsional | `true` (`.env.example`) | Mengaktifkan tombol **Dev Quick Login** (hanya aktif saat `NODE_ENV !== "production"` dan bernilai `"true"`) |

> [!WARNING]
> **Dev Quick Login** otomatis dinonaktifkan di build/runtime production (`NODE_ENV=production`) meskipun `ENABLE_DEV_AUTH` terpasang. Di production, wajib mengisi `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `SESSION_SECRET`.

---

## Data & Akun Seed Demo

Menjalankan `bun run db:seed` mengisi data demo idempoten berikut:

- **Akun Dev Quick Login / Demo:**
  - Admin: `admin@falah-asn.local` (`Admin Falah ASN`)
  - Peserta: `budi.santoso@gmail.com` (`Budi Santoso`), serta 3 peserta leaderboard demo (`siti.rahma@gmail.com`, `rizky.pratama@gmail.com`, `dewi.lestari@gmail.com`)
- **24 Soal Contoh:** 7 TWK, 10 TIU (3 verbal, 4 numerik ber-LaTeX, 3 figural ber-SVG geometris), dan 7 TKP (skala unik `1–5`).
- **2 Paket Tryout Demo:**
  - `tryout-skd-batch-1-demo` — Tryout SKD mini (24 soal, 30 menit, `after_submit`, lengkap dengan 3 hasil peserta demo di leaderboard).
  - `tryout-skd-uji-mepet-periode` — Paket untuk menguji peringatan dan pemotongan waktu otomatis (*hard cutoff*) saat sisa periode < durasi normal, dengan kebijakan pembahasan `after_period_end`.
- **Template Import Soal:**
  - [contoh-import-soal.csv](./public/templates/contoh-import-soal.csv)
  - [contoh-import-soal.json](./public/templates/contoh-import-soal.json)

---

## Perintah NPM / Bun

| Perintah | Deskripsi |
| --- | --- |
| `bun run dev` | Menjalankan server development SSR dengan HMR |
| `bun run build` | Membangun bundle client & server untuk production |
| `bun run start` | Menjalankan server production dari `./build/server/index.js` |
| `bun run typecheck` | Menjalankan `react-router typegen` dan `tsc --noEmit` |
| `bun run db:generate` | Menghasilkan file migrasi Drizzle (`--output json`) |
| `bun run db:push` | Sinkronisasi cepat skema Drizzle ke database (`--output json`) |
| `bun run db:migrate` | Menjalankan runner migrasi (`app/db/migrate.ts`) |
| `bun run db:seed` | Mengisi database dengan data demo (`app/db/seed.ts`) |
| `bun test` | Menjalankan unit test dengan `bun:test` |

---

## Struktur Proyek & Rute

```text
app/
├── components/
│   ├── exam/               # Komponen modular Exam Runner (timer, card, navigator, anti-cheat)
│   ├── ui/                 # Komponen shadcn/ui (base-nova / @base-ui/react)
│   ├── admin-shell.tsx     # Sidebar navigasi Admin
│   ├── app-shell.tsx       # Navigasi responsif Peserta
│   ├── math-content.tsx    # Renderer Markdown ringan + KaTeX (trust: false)
│   ├── safe-svg.tsx        # Renderer SVG aman (native Sanitizer API + DOMPurify fallback)
│   └── theme-toggle.tsx    # Pilihan tema Sistem / Terang / Gelap
├── db/
│   ├── schema.ts           # Enum & tabel PostgreSQL (UUIDv7)
│   ├── relations.ts        # Relasi Drizzle v1 (defineRelations)
│   ├── index.ts            # Koneksi bun:sql
│   ├── migrate.ts          # Runner migrasi
│   └── seed.ts             # Data seed demo idempoten
├── lib/
│   ├── auth-middleware.server.ts
│   ├── cpns-rules.ts       # Aturan SKD, passing grade, tie-breaker, timer & reveal policy
│   ├── env.server.ts       # Pembaca & validasi environment variable
│   ├── exam-engine.server.ts
│   ├── google-oauth.server.ts
│   ├── question-import.server.ts
│   ├── session.server.ts
│   └── svg-sanitizer.ts    # Allowlist validator & sanitizer SVG sisi server
├── routes/
│   ├── home.tsx            # Landing page (/)
│   ├── auth/               # /login, /auth/google, /auth/google/callback, /auth/dev-login, /logout
│   ├── app/                # /dashboard, /tryouts, /tryouts/:slug, /tryouts/:slug/leaderboard, /practice, /history, /results/:attemptId
│   ├── exam/run.tsx        # Exam Runner terisolasi (/exam/:attemptId)
│   └── admin/              # /admin, /admin/questions(+new/:id/edit/import), /admin/packages(+new/:id/edit/:id/monitoring)
├── context.server.ts       # React Router v8 context untuk auth & RBAC
├── root.tsx                # Anti-FOUC script, ToastProvider, lang="id"
└── routes.ts               # Definisi rute
drizzle/                    # Migrasi SQL & snapshot format JSON
public/templates/           # Contoh file CSV & JSON siap impor
tests/                      # Unit test (bun:test)
```

---

## Keamanan, Timer, & Anti-Cheat

- **Timer Server-Synced & Hard Cutoff:** Saat ujian dimulai, server menghitung `endsAt = enforceHardCutoff && availableUntil ? min(startedAt + durasi, availableUntil) : startedAt + durasi` dan mengunci urutan soal + opsi acak di `exam_attempts.question_snapshot`. Penyimpanan jawaban memberi *grace period* 3 detik (`answerGraceMs = 3000`). Jika sisa periode kurang dari durasi normal, peserta melihat peringatan dan konfirmasi sebelum memulai (`cutoffTruncated = true`).
- **Kerahasiaan Kunci Jawaban:** Loader `/exam/:attemptId` tidak pernah mengirimkan `option.score`, `explanation`, maupun `explanationSvg` selama attempt berstatus `in_progress`. Penghitungan skor dilakukan sepenuhnya di server dalam transaksi saat submit/expire.
- **Anti-Cheat Non-Destruktif:** Listener `visibilitychange` & `window.blur` mencatat perpindahan tab via `useFetcher` dan menampilkan peringatan ringan beserta penghitung (`tabSwitchCount`). Jika melebihi batas (default `maxTabSwitches = 5`), sistem hanya menandai `flaggedCheat = true` di laporan Admin — **ujian tetap berjalan normal** tanpa diskualifikasi otomatis. Dilengkapi pencegahan `copy`/`cut`/`contextmenu`, `beforeunload`, dan `useBlocker` `AlertDialog`.
- **Sanitasi Konten 2 Lapis:**
  - **LaTeX:** Dirender menggunakan KaTeX dengan `trust: false` dan `throwOnError: false`.
  - **SVG Figural:** Lapis 1 memvalidasi dengan *allowlist* ketat di server saat simpan/impor (memblokir `<script>`, `<foreignObject>`, `on*`, `javascript:`/`http:` `href`, dll.); Lapis 2 di klien memprioritaskan native Sanitizer API (`setHTML`) dengan fallback `dompurify` (`USE_PROFILES: { svg: true }`).

---

## Pengujian

Jalankan seluruh pengujian otomatis, pengecekan tipe, dan build:

```bash
bun test
bun run typecheck
bun run build
```

Cakupan pengujian di `tests/`:
- [cpns-rules.test.ts](./tests/cpns-rules.test.ts) — Evaluasi passing grade, validasi bobot soal TWK/TIU/TKP, *tie-breaker* leaderboard BKN, kalkulasi `endsAt` & *grace period*, serta kebijakan `canRevealExplanation`.
- [svg-sanitizer.test.ts](./tests/svg-sanitizer.test.ts) — Pemblokiran payload XSS pada SVG sambil mempertahankan elemen geometris TIU figural.
- [question-import.test.ts](./tests/question-import.test.ts) — Parser CSV RFC-4180 (sel multi-baris SVG & LaTeX) dan validasi bulk import JSON.

---

## Deployment Produksi (Docker)

[Dockerfile](./Dockerfile) menggunakan image multi-stage `oven/bun:1-alpine` dan menyalin hasil build, `drizzle/`, serta `app/db/`.

```bash
# Build image produksi
docker build -t falah-asn .

# Jalankan container
docker run -p 3000:3000 \
  -e DATABASE_URL="postgres://user:pass@host:5432/falah_asn" \
  -e SESSION_SECRET="secret-acak-panjang-minimal-32-karakter" \
  -e APP_URL="https://domain-anda.id" \
  -e GOOGLE_CLIENT_ID="xxx.apps.googleusercontent.com" \
  -e GOOGLE_CLIENT_SECRET="xxx" \
  -e ADMIN_EMAILS="admin@domain-anda.id" \
  falah-asn
```

Jalankan migrasi (`bun run db:migrate`) terhadap database produksi sebelum menerima trafik.
