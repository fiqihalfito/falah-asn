export const SITE_NAME = "Falah ASN";
export const SITE_LOCALE = "id_ID";
export const SITE_LANGUAGE = "id-ID";
export const DEFAULT_OG_IMAGE_PATH = "/og-image.jpg";
export const DEFAULT_OG_IMAGE_TYPE = "image/jpeg";
export const DEFAULT_LOGO_PATH = "/icon-512.png";

export const HOME_SEO = {
  title: "Falah ASN — Tryout SKD CPNS & Simulasi CAT BKN Gratis",
  description:
    "Ikhtiar tryout SKD CPNS gratis sesuai standar CAT BKN. Latih TWK, TIU, dan TKP 110 soal (100 menit) dengan pembahasan lengkap, passing grade, dan leaderboard.",
  ogImageAlt: "Falah ASN — Simulasi CAT & Tryout SKD CPNS (TWK, TIU, TKP)",
} as const;

export interface FaqItem {
  readonly question: string;
  readonly answer: string;
}

export const HOME_FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "Apa itu Falah ASN?",
    answer:
      "Falah ASN adalah platform tryout dan simulasi CAT SKD CPNS (TWK, TIU, dan TKP) sesuai standar KepmenPANRB dan BKN. Dirancang dengan tampilan tenang dan bebas distraksi, lengkap dengan pembahasan soal, evaluasi skor per subtes, serta leaderboard nasional yang adil.",
  },
  {
    question: "Berapa jumlah soal, durasi, dan passing grade SKD CPNS resmi?",
    answer:
      "Simulasi SKD CPNS terdiri dari 110 soal dengan waktu pengerjaan 100 menit, meliputi TWK 30 soal (passing grade umum 65, skor maksimal 150), TIU 35 soal (passing grade umum 80, skor maksimal 175), dan TKP 45 soal (passing grade umum 166, skor maksimal 225).",
  },
  {
    question: "Bagaimana sistem penilaian TWK, TIU, dan TKP di simulasi CAT ini?",
    answer:
      "Pada subtes TWK dan TIU, jawaban benar bernilai +5 sedangkan jawaban salah atau tidak dijawab bernilai 0. Pada subtes TKP, setiap pilihan jawaban memiliki bobot skala 1 sampai 5, dan soal yang tidak dijawab bernilai 0.",
  },
  {
    question: "Apakah tryout SKD CPNS di Falah ASN gratis?",
    answer:
      "Ya, peserta dapat mengikuti tryout SKD CPNS terjadwal maupun mengerjakan paket latihan mandiri secara gratis hanya dengan masuk menggunakan akun Google (Gmail).",
  },
  {
    question: "Bagaimana jika koneksi internet terputus saat mengerjakan tryout?",
    answer:
      "Setiap pilihan jawaban tersimpan otomatis ke server secara berkala dan timer mengacu pada jam server. Jika sinyal sempat terputus atau halaman dimuat ulang, progres pengerjaan dan sisa waktu Anda tetap aman.",
  },
  {
    question: "Bagaimana aturan urutan peringkat di leaderboard tryout SKD?",
    answer:
      "Pemeringkatan mengikuti aturan resmi BKN: peserta yang lulus seluruh passing grade diprioritaskan lebih dulu, lalu diurutkan berdasarkan total skor tertinggi, skor TKP tertinggi, skor TIU tertinggi, skor TWK tertinggi, dan waktu selesai lebih cepat.",
  },
] as const;

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

export function toAbsoluteUrl(origin: string, path: string): string {
  const base = normalizeOrigin(origin);
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export function buildHomeJsonLd(params: {
  origin: string;
  totalQuestions: number;
}): Record<string, unknown> {
  const origin = normalizeOrigin(params.origin);
  const homeUrl = `${origin}/`;
  const logoUrl = toAbsoluteUrl(origin, DEFAULT_LOGO_PATH);
  const ogImageUrl = toAbsoluteUrl(origin, DEFAULT_OG_IMAGE_PATH);

  const featureList = [
    "Simulasi CAT SKD CPNS 110 soal (TWK 30, TIU 35, TKP 45) durasi 100 menit",
    "Evaluasi skor dan passing grade resmi KepmenPANRB (Umum, Cumlaude, Disabilitas/Papua)",
    "Leaderboard nasional dengan aturan tie-breaker resmi BKN",
    "Auto-save jawaban dan timer akurat berbasis server",
    ...(params.totalQuestions > 0
      ? [`Bank soal terkurasi ${params.totalQuestions}+ soal TWK, TIU, dan TKP`]
      : []),
  ];

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: SITE_NAME,
        url: homeUrl,
        logo: {
          "@type": "ImageObject",
          url: logoUrl,
          width: 512,
          height: 512,
        },
        description: HOME_SEO.description,
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: homeUrl,
        name: SITE_NAME,
        description: HOME_SEO.description,
        inLanguage: SITE_LANGUAGE,
        publisher: { "@id": `${origin}/#organization` },
      },
      {
        "@type": "WebPage",
        "@id": `${origin}/#webpage`,
        url: homeUrl,
        name: HOME_SEO.title,
        description: HOME_SEO.description,
        inLanguage: SITE_LANGUAGE,
        isPartOf: { "@id": `${origin}/#website` },
        about: { "@id": `${origin}/#app` },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: ogImageUrl,
          width: 1200,
          height: 630,
        },
      },
      {
        "@type": "WebApplication",
        "@id": `${origin}/#app`,
        name: `${SITE_NAME} — Simulasi CAT SKD CPNS`,
        url: homeUrl,
        description: HOME_SEO.description,
        applicationCategory: "EducationalApplication",
        operatingSystem: "All",
        browserRequirements: "Requires JavaScript. Requires HTML5.",
        inLanguage: SITE_LANGUAGE,
        isAccessibleForFree: true,
        image: ogImageUrl,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "IDR",
        },
        featureList,
        provider: { "@id": `${origin}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${origin}/#faq`,
        url: `${origin}/#faq`,
        inLanguage: SITE_LANGUAGE,
        mainEntity: HOME_FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
          },
        })),
      },
    ],
  };
}

export function buildRobotsTxt(origin: string): string {
  const sitemapUrl = toAbsoluteUrl(origin, "/sitemap.xml");
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /auth/",
    "Disallow: /dashboard",
    "Disallow: /exam/",
    "Disallow: /history",
    "Disallow: /logout",
    "Disallow: /practice",
    "Disallow: /results/",
    "Disallow: /tryouts",
    "",
    `Sitemap: ${sitemapUrl}`,
    "",
  ].join("\n");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export function buildSitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const parts = [`    <loc>${escapeXml(entry.loc)}</loc>`];
      if (entry.lastmod) parts.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
      if (entry.changefreq) {
        parts.push(`    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`);
      }
      if (entry.priority) parts.push(`    <priority>${escapeXml(entry.priority)}</priority>`);
      return `  <url>\n${parts.join("\n")}\n  </url>`;
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
    "",
  ].join("\n");
}
