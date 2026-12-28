import { eq, and, or, sql } from "drizzle-orm";
import { db, sqlClient } from "./index";
import {
  attemptAnswers,
  examAttempts,
  examPackages,
  packageQuestions,
  questions,
  users,
  type QuestionOption,
} from "./schema";
import { computeAttemptEndsAt, evaluatePassingGrade, OPTION_KEYS } from "~/lib/cpns-rules";

type SeedQuestion = {
  id: string;
  category: "TWK" | "TIU" | "TKP";
  subtopic: string;
  difficulty: "mudah" | "sedang" | "sulit";
  stem: string;
  stemSvg?: string;
  options: QuestionOption[];
  explanation: string;
  explanationSvg?: string;
};

const figuralSequenceStem = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 110" width="100%" height="110" role="img" aria-label="Deret rotasi panah">
  <rect x="8" y="10" width="90" height="90" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <g transform="translate(53,55) rotate(0)">
    <line x1="0" y1="26" x2="0" y2="-22" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
    <polygon points="0,-30 -10,-14 10,-14" fill="currentColor" />
    <circle cx="0" cy="24" r="4" fill="currentColor" />
  </g>
  <rect x="114" y="10" width="90" height="90" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <g transform="translate(159,55) rotate(45)">
    <line x1="0" y1="26" x2="0" y2="-22" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
    <polygon points="0,-30 -10,-14 10,-14" fill="currentColor" />
    <circle cx="0" cy="24" r="4" fill="currentColor" />
  </g>
  <rect x="220" y="10" width="90" height="90" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <g transform="translate(265,55) rotate(90)">
    <line x1="0" y1="26" x2="0" y2="-22" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
    <polygon points="0,-30 -10,-14 10,-14" fill="currentColor" />
    <circle cx="0" cy="24" r="4" fill="currentColor" />
  </g>
  <rect x="326" y="10" width="90" height="90" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <g transform="translate(371,55) rotate(135)">
    <line x1="0" y1="26" x2="0" y2="-22" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
    <polygon points="0,-30 -10,-14 10,-14" fill="currentColor" />
    <circle cx="0" cy="24" r="4" fill="currentColor" />
  </g>
  <rect x="432" y="10" width="80" height="90" rx="10" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="6 5" />
  <text x="472" y="64" font-size="34" font-weight="700" text-anchor="middle" fill="currentColor">?</text>
</svg>`;

const arrowOptionSvg = (deg: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="72" height="72">
  <rect x="4" y="4" width="72" height="72" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <g transform="translate(40,40) rotate(${deg})">
    <line x1="0" y1="22" x2="0" y2="-18" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
    <polygon points="0,-26 -9,-12 9,-12" fill="currentColor" />
    <circle cx="0" cy="20" r="3.5" fill="currentColor" />
  </g>
</svg>`;

const figuralAnalogyStem = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 110" width="100%" height="110" role="img" aria-label="Analogi perubahan bangun datar">
  <rect x="10" y="12" width="86" height="86" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <polygon points="53,26 80,76 26,76" fill="none" stroke="currentColor" stroke-width="3" />
  <text x="108" y="62" font-size="22" font-weight="700" text-anchor="middle" fill="currentColor">→</text>
  <rect x="122" y="12" width="86" height="86" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <rect x="142" y="32" width="46" height="46" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="3" />
  <text x="228" y="62" font-size="24" font-weight="700" text-anchor="middle" fill="currentColor">::</text>
  <rect x="248" y="12" width="86" height="86" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <polygon points="291,25 318,45 308,78 274,78 264,45" fill="none" stroke="currentColor" stroke-width="3" />
  <text x="348" y="62" font-size="22" font-weight="700" text-anchor="middle" fill="currentColor">→</text>
  <rect x="364" y="12" width="86" height="86" rx="10" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="6 5" />
  <text x="407" y="64" font-size="34" font-weight="700" text-anchor="middle" fill="currentColor">?</text>
</svg>`;

const polygonOptionSvg = (sides: number, filled: boolean) => {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (-Math.PI / 2) + (2 * Math.PI * i) / sides;
    const x = 40 + 23 * Math.cos(angle);
    const y = 40 + 23 * Math.sin(angle);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const fillAttr = filled ? 'fill="currentColor" fill-opacity="0.28"' : 'fill="none"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="72" height="72">
  <rect x="4" y="4" width="72" height="72" rx="10" fill="none" stroke="currentColor" stroke-width="2" />
  <polygon points="${pts.join(" ")}" ${fillAttr} stroke="currentColor" stroke-width="3" stroke-linejoin="round" />
</svg>`;
};

const figuralOddOneOutStem = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 110" width="100%" height="110" role="img" aria-label="Pola titik di dalam bangun datar">
  <text x="260" y="34" font-size="14" font-weight="600" text-anchor="middle" fill="currentColor">Manakah pola yang BERBEDA dari keempat pola lainnya?</text>
  <text x="260" y="58" font-size="12" text-anchor="middle" fill="currentColor" opacity="0.75">Perhatikan jumlah sudut bangun dan jumlah titik hitam di dalamnya.</text>
  <line x1="80" y1="74" x2="440" y2="74" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.5" />
  <circle cx="235" cy="92" r="4" fill="currentColor" />
  <circle cx="260" cy="92" r="4" fill="currentColor" />
  <circle cx="285" cy="92" r="4" fill="currentColor" />
</svg>`;

const shapeDotsOptionSvg = (sides: number, dots: number) => {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (-Math.PI / 2) + (2 * Math.PI * i) / sides;
    const x = 40 + 26 * Math.cos(angle);
    const y = 40 + 26 * Math.sin(angle);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const dotEls: string[] = [];
  for (let d = 0; d < dots; d++) {
    const x = 40 + (d - (dots - 1) / 2) * 8;
    const y = dots > 4 ? 36 + (d % 2) * 9 : 40;
    dotEls.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.8" fill="currentColor" />`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="76" height="76">
  <polygon points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" />
  ${dotEls.join("")}
</svg>`;
};

const SEED_QUESTIONS: SeedQuestion[] = [
  // ===================== TWK (7 Soal) =====================
  {
    id: "seed-twk-01",
    category: "TWK",
    subtopic: "Nasionalisme",
    difficulty: "mudah",
    stem: "Di era digitalisasi ekonomi, seorang ASN memprioritaskan pembelian produk UMKM lokal dalam pengadaan konsumsi rapat dinas selama memenuhi spesifikasi dan harga wajar. Sikap tersebut paling tepat mencerminkan nilai...",
    options: [
      { key: "A", text: "Chauvinisme yang berlebihan terhadap produk asing", score: 0 },
      { key: "B", text: "Nasionalisme ekonomi untuk memperkuat kemandirian bangsa", score: 5 },
      { key: "C", text: "Primordialisme daerah demi kepentingan kelompok tertentu", score: 0 },
      { key: "D", text: "Eksklusivitas birokrasi terhadap pelaku usaha besar", score: 0 },
      { key: "E", text: "Etnosentrisme dalam pengambilan kebijakan publik", score: 0 },
    ],
    explanation:
      "Nasionalisme ekonomi terwujud melalui tindakan nyata seperti mencintai dan memprioritaskan produk dalam negeri/UMKM lokal untuk mendorong kemandirian ekonomi nasional tanpa menutup diri secara ekstrem.",
  },
  {
    id: "seed-twk-02",
    category: "TWK",
    subtopic: "Integritas",
    difficulty: "mudah",
    stem: "Seorang pejabat pengadaan barang menerima bingkisan bernilai besar dari vendor pemenang tender di luar jam kerja dengan alasan ucapan terima kasih pribadi. Tindakan yang paling sesuai dengan nilai integritas ASN adalah...",
    options: [
      { key: "A", text: "Menerima karena diberikan di luar jam kerja kantor", score: 0 },
      { key: "B", text: "Menyimpannya sementara lalu membagikannya kepada staf", score: 0 },
      { key: "C", text: "Menolak secara tegas dan melaporkan potensi gratifikasi kepada UPG atau KPK", score: 5 },
      { key: "D", text: "Menerima jika nilainya dirasa wajar menurut kebiasaan masyarakat", score: 0 },
      { key: "E", text: "Meminta vendor mengirimkannya langsung ke alamat keluarga", score: 0 },
    ],
    explanation:
      "Berdasarkan UU Tipikor dan kode etik ASN, pemberian yang berhubungan dengan jabatan dan berlawanan dengan kewajiban termasuk gratifikasi yang wajib ditolak atau dilaporkan kepada Unit Pengendalian Gratifikasi (UPG)/KPK.",
  },
  {
    id: "seed-twk-03",
    category: "TWK",
    subtopic: "Bela Negara",
    difficulty: "sedang",
    stem: "Upaya bela negara tidak selalu dilakukan melalui angkat senjata. Dalam konteks ancaman siber dan disinformasi modern, bentuk bela negara yang paling relevan bagi masyarakat sipil dan ASN adalah...",
    options: [
      { key: "A", text: "Menyebarkan ulang informasi viral agar cepat diketahui publik", score: 0 },
      { key: "B", text: "Menerapkan literasi digital, verifikasi fakta, dan menjaga kerahasiaan data negara", score: 5 },
      { key: "C", text: "Menghindari seluruh penggunaan teknologi informasi dalam pelayanan", score: 0 },
      { key: "D", text: "Menyerahkan sepenuhnya urusan keamanan informasi kepada TNI", score: 0 },
      { key: "E", text: "Membatasi akses publik terhadap seluruh kanal informasi resmi", score: 0 },
    ],
    explanation:
      "Ancaman non-militer seperti hoaks, polarisasi digital, dan kebocoran data dihadapi dengan kesadaran berbangsa, literasi digital, saring sebelum berbagi, serta kepatuhan pada keamanan informasi negara.",
  },
  {
    id: "seed-twk-04",
    category: "TWK",
    subtopic: "Pilar Negara",
    difficulty: "sedang",
    stem: "Dalam sistem ketatanegaraan Indonesia pasca-amandemen UUD NRI Tahun 1945, hubungan antara DPR dan Presiden mencerminkan prinsip **checks and balances**. Hal ini terlihat pada mekanisme...",
    options: [
      { key: "A", text: "Presiden dapat membubarkan DPR apabila RUU ditolak", score: 0 },
      { key: "B", text: "DPR menetapkan langsung menteri tanpa persetujuan Presiden", score: 0 },
      { key: "C", text: "Pembahasan bersama RUU oleh DPR dan Presiden untuk memperoleh persetujuan bersama", score: 5 },
      { key: "D", text: "MPR memilih dan memberhentikan Presiden setiap tahun", score: 0 },
      { key: "E", text: "Mahkamah Agung berwenang membatalkan hasil pemilu legislatif", score: 0 },
    ],
    explanation:
      "Pasal 20 ayat (2) UUD 1945 menegaskan setiap rancangan undang-undang dibahas oleh DPR dan Presiden untuk mendapat persetujuan bersama, serta Presiden tidak dapat membekukan atau membubarkan DPR (Pasal 7C).",
  },
  {
    id: "seed-twk-05",
    category: "TWK",
    subtopic: "Pilar Negara",
    difficulty: "sedang",
    stem: "Pancasila sebagai **staatsidee** dan **philosophische grondslag** memiliki konsekuensi hukum bahwa setiap peraturan perundang-undangan di Indonesia...",
    options: [
      { key: "A", text: "Boleh menyimpang dari sila Pancasila dalam kondisi ekonomi sulit", score: 0 },
      { key: "B", text: "Hanya wajib merujuk Pancasila pada peraturan tingkat undang-undang", score: 0 },
      { key: "C", text: "Tidak boleh bertentangan dengan nilai-nilai Pancasila sebagai sumber dari segala sumber hukum", score: 5 },
      { key: "D", text: "Ditentukan sepenuhnya oleh konvensi internasional di atas Pancasila", score: 0 },
      { key: "E", text: "Dapat menggantikan Pancasila melalui peraturan daerah", score: 0 },
    ],
    explanation:
      "Sesuai Pasal 2 UU No. 12 Tahun 2011 jo. perubahannya, Pancasila merupakan sumber segala sumber hukum negara, sehingga seluruh regulasi dari pusat hingga daerah wajib selaras dengannya.",
  },
  {
    id: "seed-twk-06",
    category: "TWK",
    subtopic: "Bahasa Negara",
    difficulty: "mudah",
    stem: "Manakah di antara kalimat dinas berikut yang penulisannya **paling efektif dan baku** sesuai EYD V?",
    options: [
      { key: "A", text: "Para peserta-peserta diharapkan hadir tepat waktu.", score: 0 },
      { key: "B", text: "Rapat koordinasi tersebut membahas mengenai efisiensi anggaran.", score: 0 },
      { key: "C", text: "Seluruh pegawai diwajibkan mengikuti apel pagi pukul 07.30 WIB.", score: 5 },
      { key: "D", text: "Demi untuk kelancaran acara, dimohon hadir lebih awal.", score: 0 },
      { key: "E", text: "Surat edaran ini adalah merupakan pedoman kerja bersama.", score: 0 },
    ],
    explanation:
      "Opsi C bebas dari pleonasme. Opsi A (para peserta-peserta), B (membahas mengenai), D (demi untuk), dan E (adalah merupakan) mengandung pemborosan kata.",
  },
  {
    id: "seed-twk-07",
    category: "TWK",
    subtopic: "Nasionalisme",
    difficulty: "sulit",
    stem: "Semboyan *Bhinneka Tunggal Ika* diambil dari kitab Sutasoma karya Mpu Tantular. Dalam praktik pemerintahan modern, penerapan prinsip ini bertujuan mencegah...",
    options: [
      { key: "A", text: "Akulturasi budaya antarwilayah yang memperkaya seni nasional", score: 0 },
      { key: "B", text: "Kerja sama antarumat beragama dalam kegiatan sosial kemasyarakatan", score: 0 },
      { key: "C", text: "Disintegrasi bangsa akibat diskriminasi dan intoleransi terhadap perbedaan", score: 5 },
      { key: "D", text: "Pertukaran pelajar dan ASN lintas provinsi", score: 0 },
      { key: "E", text: "Pelestarian bahasa daerah berdampingan dengan Bahasa Indonesia", score: 0 },
    ],
    explanation:
      "Bhinneka Tunggal Ika menegaskan persatuan dalam keberagaman guna mencegah konflik horizontal, diskriminasi, dan ancaman disintegrasi bangsa.",
  },

  // ===================== TIU (10 Soal: Verbal + Numerik LaTeX + Figural SVG) =====================
  {
    id: "seed-tiu-01",
    category: "TIU",
    subtopic: "Verbal - Analogi",
    difficulty: "mudah",
    stem: "**DOKTER : STETOSKOP** memiliki padanan hubungan yang sama dengan...",
    options: [
      { key: "A", text: "Pelukis : Galeri", score: 0 },
      { key: "B", text: "Koki : Restoran", score: 0 },
      { key: "C", text: "Arsitek : Penggaris", score: 5 },
      { key: "D", text: "Guru : Murid", score: 0 },
      { key: "E", text: "Penulis : Penerbit", score: 0 },
    ],
    explanation:
      "Hubungannya adalah *profesi : alat kerja utama yang digunakan*. Dokter menggunakan stetoskop, sebagaimana arsitek menggunakan penggaris.",
  },
  {
    id: "seed-tiu-02",
    category: "TIU",
    subtopic: "Verbal - Silogisme",
    difficulty: "sedang",
    stem: "Semua peserta yang lulus SKD memiliki skor di atas nilai ambang batas.\nSebagian pelamar formasi analis memiliki skor di atas nilai ambang batas.\nKesimpulan yang **pasti benar** adalah...",
    options: [
      { key: "A", text: "Semua pelamar formasi analis lulus SKD.", score: 0 },
      { key: "B", text: "Tidak ada pelamar formasi analis yang gagal SKD.", score: 0 },
      { key: "C", text: "Semua yang memiliki skor di atas ambang batas melamar analis.", score: 0 },
      { key: "D", text: "Sebagian pelamar formasi analis tidak memiliki skor di atas ambang batas, atau tidak dapat disimpulkan pasti lulus.", score: 5 },
      { key: "E", text: "Seluruh peserta yang lulus SKD berasal dari formasi analis.", score: 0 },
    ],
    explanation:
      "Pola silogisme: *Semua A adalah B; Sebagian C adalah B*. Tidak ada hubungan pasti bahwa sebagian C adalah A (karena B belum tentu hanya A).",
  },
  {
    id: "seed-tiu-03",
    category: "TIU",
    subtopic: "Verbal - Analitis",
    difficulty: "sulit",
    stem: "Lima ASN—Ayu, Bima, Citra, Dito, dan Eka—duduk berderet dari kursi 1 hingga 5. Citra duduk tepat di sebelah kiri Dito. Ayu tidak duduk di ujung mana pun dan berada tepat di antara Bima dan Citra. Jika Bima duduk di kursi 1, siapakah yang duduk di kursi 5?",
    options: [
      { key: "A", text: "Ayu", score: 0 },
      { key: "B", text: "Bima", score: 0 },
      { key: "C", text: "Citra", score: 0 },
      { key: "D", text: "Dito", score: 0 },
      { key: "E", text: "Eka", score: 5 },
    ],
    explanation:
      "Urutan dari kiri ke kanan: Bima (1), Ayu (2), Citra (3), Dito (4), dan tersisa Eka di kursi 5.",
  },
  {
    id: "seed-tiu-04",
    category: "TIU",
    subtopic: "Numerik - Berhitung",
    difficulty: "mudah",
    stem: "Hasil dari operasi pecahan berikut adalah...\n\n$$\\frac{3}{4} + \\frac{5}{6} - \\frac{7}{12}$$",
    options: [
      { key: "A", text: "$$\\frac{1}{2}$$", score: 0 },
      { key: "B", text: "$$\\frac{3}{4}$$", score: 0 },
      { key: "C", text: "$$1$$", score: 5 },
      { key: "D", text: "$$\\frac{5}{4}$$", score: 0 },
      { key: "E", text: "$$\\frac{7}{6}$$", score: 0 },
    ],
    explanation:
      "Samakan penyebut menjadi $12$:\n\n$$\\frac{9}{12} + \\frac{10}{12} - \\frac{7}{12} = \\frac{12}{12} = 1$$",
  },
  {
    id: "seed-tiu-05",
    category: "TIU",
    subtopic: "Numerik - Berhitung",
    difficulty: "sedang",
    stem: "Nilai dari bentuk akar dan pangkat berikut adalah...\n\n$$\\sqrt{144} + \\frac{2^5 - 4}{\\sqrt{49}}$$",
    options: [
      { key: "A", text: "$$14$$", score: 0 },
      { key: "B", text: "$$16$$", score: 5 },
      { key: "C", text: "$$18$$", score: 0 },
      { key: "D", text: "$$20$$", score: 0 },
      { key: "E", text: "$$22$$", score: 0 },
    ],
    explanation:
      "Hitung tiap suku:\n\n$$\\sqrt{144} = 12, \\quad 2^5 = 32, \\quad \\sqrt{49} = 7$$\n\nSehingga:\n\n$$12 + \\frac{32 - 4}{7} = 12 + \\frac{28}{7} = 12 + 4 = 16$$",
  },
  {
    id: "seed-tiu-06",
    category: "TIU",
    subtopic: "Numerik - Deret Angka",
    difficulty: "sedang",
    stem: "Tentukan dua bilangan berikutnya dari deret angka berikut:\n\n$$3,\\; 6,\\; 11,\\; 18,\\; 27,\\; \\dots,\\; \\dots$$",
    options: [
      { key: "A", text: "$36$ dan $47$", score: 0 },
      { key: "B", text: "$38$ dan $51$", score: 5 },
      { key: "C", text: "$38$ dan $49$", score: 0 },
      { key: "D", text: "$40$ dan $53$", score: 0 },
      { key: "E", text: "$39$ dan $52$", score: 0 },
    ],
    explanation:
      "Selisih antar suku adalah bilangan ganjil berurutan: $+3, +5, +7, +9$. Maka dua selisih berikutnya adalah $+11$ dan $+13$:\n\n$$27 + 11 = 38, \\quad 38 + 13 = 51$$\n\nRumus umumnya adalah $U_n = n^2 + 2$.",
  },
  {
    id: "seed-tiu-07",
    category: "TIU",
    subtopic: "Numerik - Perbandingan Kuantitatif",
    difficulty: "sulit",
    stem: "Sebuah proyek digitalisasi arsip dapat diselesaikan oleh $12$ orang dalam waktu $15$ hari. Jika manajer menambahkan $6$ orang pekerja dengan kemampuan sama, misalkan $P$ adalah lama waktu penyelesaian (dalam hari) setelah penambahan pekerja dan $Q = 10$. Manakah hubungan yang benar antara $P$ dan $Q$?",
    options: [
      { key: "A", text: "$P > Q$", score: 0 },
      { key: "B", text: "$P < Q$", score: 0 },
      { key: "C", text: "$P = Q$", score: 5 },
      { key: "D", text: "$2P = Q$", score: 0 },
      { key: "E", text: "Informasi tidak cukup untuk menentukan hubungan $P$ dan $Q$", score: 0 },
    ],
    explanation:
      "Perbandingan berbalik nilai:\n\n$$12 \\times 15 = (12 + 6) \\times P \\implies 180 = 18P \\implies P = 10$$\n\nKarena $Q = 10$, maka $P = Q$.",
  },
  {
    id: "seed-tiu-08",
    category: "TIU",
    subtopic: "Figural - Serial",
    difficulty: "mudah",
    stem: "Perhatikan deret gambar berikut. Tentukan gambar selanjutnya yang tepat untuk menggantikan tanda `?`.",
    stemSvg: figuralSequenceStem,
    options: [
      { key: "A", text: "Rotasi 180° (menunjuk ke bawah)", svg: arrowOptionSvg(180), score: 5 },
      { key: "B", text: "Rotasi 225°", svg: arrowOptionSvg(225), score: 0 },
      { key: "C", text: "Rotasi 270° (menunjuk ke kiri)", svg: arrowOptionSvg(270), score: 0 },
      { key: "D", text: "Rotasi 315°", svg: arrowOptionSvg(315), score: 0 },
      { key: "E", text: "Rotasi 0° (menunjuk ke atas)", svg: arrowOptionSvg(0), score: 0 },
    ],
    explanation:
      "Setiap langkah, panah berputar searah jarum jam sebesar $45^\\circ$: $0^\\circ \\to 45^\\circ \\to 90^\\circ \\to 135^\\circ \\to 180^\\circ$ (menunjuk lurus ke bawah).",
  },
  {
    id: "seed-tiu-09",
    category: "TIU",
    subtopic: "Figural - Analogi",
    difficulty: "sedang",
    stem: "Tentukan gambar yang memiliki hubungan analogi yang sama seperti pasangan pertama.",
    stemSvg: figuralAnalogyStem,
    options: [
      { key: "A", text: "Segi lima diarsir", svg: polygonOptionSvg(5, true), score: 0 },
      { key: "B", text: "Segi enam tidak diarsir", svg: polygonOptionSvg(6, false), score: 0 },
      { key: "C", text: "Segi enam diarsir", svg: polygonOptionSvg(6, true), score: 5 },
      { key: "D", text: "Segi tujuh diarsir", svg: polygonOptionSvg(7, true), score: 0 },
      { key: "E", text: "Segi empat diarsir", svg: polygonOptionSvg(4, true), score: 0 },
    ],
    explanation:
      "Aturan transformasi: jumlah sisi bertambah $1$ (segitiga $\\to$ segi empat) dan bagian dalam berubah dari kosong menjadi diarsir. Maka segi lima kosong berubah menjadi **segi enam diarsir**.",
  },
  {
    id: "seed-tiu-10",
    category: "TIU",
    subtopic: "Figural - Ketidaksamaan",
    difficulty: "sulit",
    stem: "Amati kelima pilihan gambar berikut dengan cermat.",
    stemSvg: figuralOddOneOutStem,
    options: [
      { key: "A", text: "Segitiga dengan 3 titik", svg: shapeDotsOptionSvg(3, 3), score: 0 },
      { key: "B", text: "Segi empat dengan 4 titik", svg: shapeDotsOptionSvg(4, 4), score: 0 },
      { key: "C", text: "Segi lima dengan 5 titik", svg: shapeDotsOptionSvg(5, 5), score: 0 },
      { key: "D", text: "Segi enam dengan 4 titik", svg: shapeDotsOptionSvg(6, 4), score: 5 },
      { key: "E", text: "Segi enam dengan 6 titik", svg: shapeDotsOptionSvg(6, 6), score: 0 },
    ],
    explanation:
      "Empat opsi lainnya (A, B, C, E) memiliki aturan **jumlah titik sama dengan jumlah sisi bangun**. Hanya opsi D (segi enam dengan $4$ titik) yang menyimpang.",
  },

  // ===================== TKP (7 Soal, skala unik 1..5) =====================
  {
    id: "seed-tkp-01",
    category: "TKP",
    subtopic: "Pelayanan Publik",
    difficulty: "mudah",
    stem: "Lima menit sebelum loket layanan ditutup, seorang warga lansia datang dari luar kota dengan berkas yang kurang lengkap satu lembar fotokopi. Sikap Anda adalah...",
    options: [
      { key: "A", text: "Meminta warga pulang dan kembali lagi minggu depan.", score: 1 },
      { key: "B", text: "Menyarankan warga mencari tempat fotokopi sendiri lalu kembali besok.", score: 2 },
      { key: "C", text: "Menerima berkas apa adanya tanpa mencatat kekurangannya.", score: 3 },
      { key: "D", text: "Menjelaskan kekurangan berkas dengan ramah dan memberi opsi jadwal prioritas esok hari.", score: 4 },
      { key: "E", text: "Membantu memfotokopi berkas di mesin kantor jika diizinkan SOP dan memproses layanan hingga tuntas dengan sopan.", score: 5 },
    ],
    explanation:
      "Aspek Pelayanan Publik menuntut empati, ketanggapan, dan penyelesaian tuntas sesuai SOP terutama bagi kelompok rentan seperti lansia.",
  },
  {
    id: "seed-tkp-02",
    category: "TKP",
    subtopic: "Jejaring Kerja",
    difficulty: "sedang",
    stem: "Anda ditugaskan berkolaborasi dengan divisi lain yang memiliki gaya kerja sangat berbeda dan sering terlambat merespons pesan. Langkah paling efektif yang Anda ambil adalah...",
    options: [
      { key: "A", text: "Mengerjakan seluruh bagian divisi tersebut sendirian tanpa berkoordinasi.", score: 2 },
      { key: "B", text: "Melaporkan langsung ke atasan puncak bahwa divisi lain tidak kooperatif.", score: 1 },
      { key: "C", text: "Menunggu saja sampai divisi tersebut mengirimkan datanya.", score: 3 },
      { key: "D", text: "Mengirim pengingat rutin melalui email setiap hari.", score: 4 },
      { key: "E", text: "Menginisiasi rapat singkat tatap muka/daring untuk menyepakati jadwal, PIC, dan kanal komunikasi bersama.", score: 5 },
    ],
    explanation:
      "Jejaring Kerja mengutamakan komunikasi proaktif, sinergi lintas unit, dan penyelarasan ekspektasi bersama tanpa menyalahkan pihak lain.",
  },
  {
    id: "seed-tkp-03",
    category: "TKP",
    subtopic: "Sosial Budaya",
    difficulty: "mudah",
    stem: "Anda ditempatkan bertugas di daerah terpencil yang memiliki adat istiadat sangat berbeda dari daerah asal Anda. Sikap yang paling tepat adalah...",
    options: [
      { key: "A", text: "Mengisolasi diri di mess agar tidak menyinggung kebiasaan warga.", score: 1 },
      { key: "B", text: "Mengajak warga mengikuti kebiasaan kota asal Anda agar lebih modern.", score: 2 },
      { key: "C", text: "Menghargai adat istiadat tersebut sebatas di luar jam kantor.", score: 3 },
      { key: "D", text: "Menghormati budaya setempat dan tetap menjaga netralitas pelayanan.", score: 4 },
      { key: "E", text: "Aktif mempelajari bahasa/adat setempat dan beradaptasi positif untuk mempererat pelayanan masyarakat.", score: 5 },
    ],
    explanation:
      "ASN wajib menjadi perekat bangsa dengan adaptabilitas tinggi, rasa hormat tulus, dan keterlibatan positif dalam masyarakat majemuk.",
  },
  {
    id: "seed-tkp-04",
    category: "TKP",
    subtopic: "Teknologi Informasi dan Komunikasi",
    difficulty: "sedang",
    stem: "Instansi Anda baru menerapkan sistem presensi dan disposisi surat berbasis digital. Beberapa rekan senior kesulitan menggunakannya dan mengeluhkan sistem baru tersebut. Anda akan...",
    options: [
      { key: "A", text: "Membiarkan mereka belajar sendiri karena panduan sudah dibagikan.", score: 1 },
      { key: "B", text: "Ikut mengeluh agar rekan senior merasa didengar.", score: 2 },
      { key: "C", text: "Mengambil alih pekerjaan digital mereka setiap hari.", score: 3 },
      { key: "D", text: "Menjelaskan fitur utama saat mereka datang bertanya.", score: 4 },
      { key: "E", text: "Membuat panduan ringkas bergambar dan mendampingi mereka praktik langsung secara bertahap.", score: 5 },
    ],
    explanation:
      "Aspek TIK menilai kesiapan beradaptasi terhadap transformasi digital sekaligus mendorong kolaborasi peningkatan literasi teknologi tim.",
  },
  {
    id: "seed-tkp-05",
    category: "TKP",
    subtopic: "Profesionalisme",
    difficulty: "sedang",
    stem: "Anda baru menyadari adanya kesalahan input angka pada laporan bulanan yang sudah dikirim kepada pimpinan satu jam lalu. Tindakan terbaik Anda adalah...",
    options: [
      { key: "A", text: "Berharap pimpinan tidak memperhatikan kesalahan kecil tersebut.", score: 1 },
      { key: "B", text: "Menunggu evaluasi akhir bulan baru menjelaskan kesalahan itu.", score: 2 },
      { key: "C", text: "Memperbaiki file di komputer tanpa memberi tahu pimpinan.", score: 3 },
      { key: "D", text: "Melaporkan kesalahan kepada pimpinan dan meminta waktu untuk memperbaiki.", score: 4 },
      { key: "E", text: "Segera mengirimkan revisi laporan akurat sambil mengakui kekeliruan secara jujur dan menambahkan pengecekan ulang agar tak terulang.", score: 5 },
    ],
    explanation:
      "Profesionalisme menekankan tanggung jawab penuh, kecepatan solusi, kejujuran atas kesalahan, dan perbaikan sistem kerja.",
  },
  {
    id: "seed-tkp-06",
    category: "TKP",
    subtopic: "Anti Radikalisme",
    difficulty: "sulit",
    stem: "Dalam grup percakapan informal rekan kerja, seseorang membagikan artikel provokatif yang merendahkan kelompok tertentu dan mengajak rekan lain menolak kebijakan negara. Respon terbaik Anda adalah...",
    options: [
      { key: "A", text: "Menyebarkan artikel tersebut ke grup lain untuk menanyakan pendapat.", score: 1 },
      { key: "B", text: "Diam saja dan tetap membaca pesan provokatif tanpa sikap.", score: 2 },
      { key: "C", text: "Langsung keluar dari grup tanpa memberikan klarifikasi apa pun.", score: 3 },
      { key: "D", text: "Mengingatkan dengan tenang bahwa grup kerja sebaiknya bebas konten SARA dan provokasi.", score: 4 },
      { key: "E", text: "Menyampaikan klarifikasi berbasis fakta dan Pancasila dengan kepala dingin, mengingatkan etika ASN, lalu melapor melalui kanal resmi bila berlanjut.", score: 5 },
    ],
    explanation:
      "Aspek Anti Radikalisme menuntut sikap tegas terhadap provokasi anti-Pancasila dengan pendekatan bijaksana, faktual, dan sesuai prosedur.",
  },
  {
    id: "seed-tkp-07",
    category: "TKP",
    subtopic: "Pelayanan Publik",
    difficulty: "sedang",
    stem: "Antrean layanan daring mengalami lonjakan tajam sehingga banyak warga menulis keluhan di kolom komentar media sosial resmi instansi. Sebagai admin layanan, langkah Anda adalah...",
    options: [
      { key: "A", text: "Menghapus komentar negatif agar citra instansi tetap baik.", score: 1 },
      { key: "B", text: "Mematikan sementara kolom komentar sampai antrean normal.", score: 2 },
      { key: "C", text: "Membalas komentar dengan pesan singkat yang sama untuk semua orang.", score: 3 },
      { key: "D", text: "Menanggapi keluhan dengan sopan dan meminta maaf atas keterlambatan.", score: 4 },
      { key: "E", text: "Merilis pengumuman transparan estimasi pemulihan, menyediakan jalur bantuan alternatif, serta melaporkan evaluasi kapasitas ke tim teknis.", score: 5 },
    ],
    explanation:
      "Transparansi komunikasi, empati, solusi praktis bagi masyarakat, dan perbaikan sistem internal merupakan puncak nilai Pelayanan Publik.",
  },
];

async function seed() {
  console.log("Memulai seed database Falah ASN...");

  // 1. Seed Users (idempoten via onConflictDoUpdate/Ignore)
  const adminEmail = "admin@falah-asn.local";
  const participantEmail = "budi.santoso@gmail.com";

  await db
    .insert(users)
    .values([
      {
        id: "seed-user-admin",
        email: adminEmail,
        name: "Admin Falah ASN",
        role: "admin",
      },
      {
        id: "seed-user-budi",
        email: participantEmail,
        name: "Budi Santoso",
        role: "participant",
      },
      {
        id: "seed-user-siti",
        email: "siti.rahma@gmail.com",
        name: "Siti Rahmawati",
        role: "participant",
      },
      {
        id: "seed-user-rizky",
        email: "rizky.pratama@gmail.com",
        name: "Rizky Pratama",
        role: "participant",
      },
      {
        id: "seed-user-dewi",
        email: "dewi.lestari@gmail.com",
        name: "Dewi Lestari",
        role: "participant",
      },
    ])
    .onConflictDoNothing({ target: users.email });

  const [adminUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, adminEmail));

  // 2. Seed Questions
  for (const q of SEED_QUESTIONS) {
    await db
      .insert(questions)
      .values({
        id: q.id,
        category: q.category,
        subtopic: q.subtopic,
        difficulty: q.difficulty,
        stem: q.stem,
        stemSvg: q.stemSvg ?? null,
        options: q.options,
        explanation: q.explanation,
        explanationSvg: q.explanationSvg ?? null,
        isActive: true,
        createdById: adminUser?.id ?? null,
      })
      .onConflictDoNothing({ target: questions.id });
  }

  // 3. Seed Packages
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const thirteenDaysLater = new Date(now.getTime() + 13 * 24 * 60 * 60 * 1000);
  const fortyFiveMinutesLater = new Date(now.getTime() + 45 * 60 * 1000);

  // Passing grade proporsional untuk mini demo 24 soal (TWK 7=35, TIU 10=50, TKP 7=35)
  const tiuSeedQuestions = SEED_QUESTIONS.filter((q) => q.category === "TIU");
  const mixedShortQuestions = [
    ...SEED_QUESTIONS.filter((q) => q.category === "TWK").slice(0, 4),
    ...SEED_QUESTIONS.filter((q) => q.category === "TIU").slice(0, 4),
    ...SEED_QUESTIONS.filter((q) => q.category === "TKP").slice(0, 4),
  ];

  const demoPackages = [
    {
      id: "seed-pkg-batch-1",
      slug: "tryout-skd-batch-1-demo",
      title: "Tryout SKD CPNS Batch 1",
      description:
        "Simulasi standar CAT BKN berisi 24 soal pilihan lengkap: TWK, TIU (Verbal, Numerik, dan Figural), serta TKP skala 1–5. Uji kesiapanmu, evaluasi hasil per subtes, dan ukur posisimu di papan peringkat.",
      mode: "tryout_skd" as const,
      status: "published" as const,
      durationMinutes: 30,
      twkPassingGrade: 20,
      tiuPassingGrade: 30,
      tkpPassingGrade: 24,
      availableFrom: oneDayAgo,
      availableUntil: thirteenDaysLater,
      enforceHardCutoff: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      enableAntiCheat: true,
      maxTabSwitches: 5,
      revealExplanationPolicy: "after_submit" as const,
      questionList: SEED_QUESTIONS,
    },
    {
      id: "seed-pkg-batch-2",
      slug: "tryout-skd-uji-mepet-periode",
      title: "Tryout SKD CPNS Batch 2 — Persiapan Akhir",
      description:
        "Latihan simulasi SKD CPNS untuk mengasah kecepatan dan ketenangan menjawab soal sebelum periode tryout ditutup. Manfaatkan sisa waktu yang ada untuk ikhtiar terbaikmu.",
      mode: "tryout_skd" as const,
      status: "published" as const,
      durationMinutes: 100,
      twkPassingGrade: 20,
      tiuPassingGrade: 30,
      tkpPassingGrade: 24,
      availableFrom: oneDayAgo,
      availableUntil: fortyFiveMinutesLater,
      enforceHardCutoff: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      enableAntiCheat: true,
      maxTabSwitches: 5,
      revealExplanationPolicy: "after_period_end" as const,
      questionList: SEED_QUESTIONS,
    },
    {
      id: "seed-pkg-practice-tiu",
      slug: "latihan-tiu-numerik-figural",
      title: "Latihan Khusus TIU — Verbal, Numerik & Figural",
      description:
        "Paket latihan fokus 10 soal TIU mencakup analogi, silogisme, analitis, berhitung, deret angka, perbandingan kuantitatif, dan figural. Boleh diulang kapan saja dengan pembahasan langsung.",
      mode: "practice" as const,
      status: "published" as const,
      durationMinutes: 15,
      twkPassingGrade: 0,
      tiuPassingGrade: 0,
      tkpPassingGrade: 0,
      availableFrom: null,
      availableUntil: null,
      enforceHardCutoff: false,
      shuffleQuestions: true,
      shuffleOptions: true,
      enableAntiCheat: false,
      maxTabSwitches: 5,
      revealExplanationPolicy: "after_submit" as const,
      questionList: tiuSeedQuestions,
    },
    {
      id: "seed-pkg-practice-mixed",
      slug: "latihan-campuran-skd-ringkas",
      title: "Latihan Ringkas Campuran TWK · TIU · TKP",
      description:
        "Pemanasan cepat 12 soal campuran (4 TWK, 4 TIU, dan 4 TKP) untuk menjaga ritme belajar harian tanpa batas periode dan tanpa leaderboard.",
      mode: "practice" as const,
      status: "published" as const,
      durationMinutes: 20,
      twkPassingGrade: 0,
      tiuPassingGrade: 0,
      tkpPassingGrade: 0,
      availableFrom: null,
      availableUntil: null,
      enforceHardCutoff: false,
      shuffleQuestions: true,
      shuffleOptions: true,
      enableAntiCheat: false,
      maxTabSwitches: 5,
      revealExplanationPolicy: "after_submit" as const,
      questionList: mixedShortQuestions,
    },
  ];

  for (const { questionList, ...pkg } of demoPackages) {
    await db
      .insert(examPackages)
      .values({ ...pkg, createdById: adminUser?.id ?? null })
      .onConflictDoUpdate({
        target: examPackages.slug,
        set: {
          title: pkg.title,
          description: pkg.description,
        },
      });

    const [savedPkg] = await db
      .select()
      .from(examPackages)
      .where(eq(examPackages.slug, pkg.slug));

    if (savedPkg) {
      for (let i = 0; i < questionList.length; i++) {
        await db
          .insert(packageQuestions)
          .values({
            packageId: savedPkg.id,
            questionId: questionList[i].id,
            position: i + 1,
          })
          .onConflictDoNothing();
      }
    }
  }

  // 4. Seed 3 completed leaderboard attempts for Batch 1 (agar leaderboard langsung hidup)
  const [batch1] = await db
    .select()
    .from(examPackages)
    .where(eq(examPackages.slug, "tryout-skd-batch-1-demo"));

  if (batch1) {
    const demoRuns = [
      {
        id: "seed-attempt-siti",
        email: "siti.rahma@gmail.com",
        twkCorrect: 6,
        tiuCorrect: 9,
        tkpTargetScore: 5,
        minutesSpent: 22,
        tabSwitchCount: 0,
      },
      {
        id: "seed-attempt-rizky",
        email: "rizky.pratama@gmail.com",
        twkCorrect: 5,
        tiuCorrect: 7,
        tkpTargetScore: 4,
        minutesSpent: 26,
        tabSwitchCount: 2,
      },
      {
        id: "seed-attempt-dewi",
        email: "dewi.lestari@gmail.com",
        twkCorrect: 4,
        tiuCorrect: 5,
        tkpTargetScore: 5,
        minutesSpent: 28,
        tabSwitchCount: 6,
      },
    ];

    for (const run of demoRuns) {
      const [u] = await db.select().from(users).where(eq(users.email, run.email));
      if (!u) continue;

      const existing = await db
        .select({ id: examAttempts.id })
        .from(examAttempts)
        .where(
          or(
            eq(examAttempts.id, run.id),
            and(
              eq(examAttempts.userId, u.id),
              eq(examAttempts.packageId, batch1.id),
            ),
          ),
        );
      if (existing.length > 0) continue;

      const startedAt = new Date(now.getTime() - (run.minutesSpent + 60) * 60 * 1000);
      const submittedAt = new Date(startedAt.getTime() + run.minutesSpent * 60 * 1000);
      const { endsAt } = computeAttemptEndsAt({
        startedAt,
        durationMinutes: batch1.durationMinutes,
      });

      const snapshot = SEED_QUESTIONS.map((q, idx) => ({
        questionId: q.id,
        order: idx + 1,
        optionOrder: [...OPTION_KEYS],
      }));

      let twk = 0;
      let tiu = 0;
      let tkp = 0;
      let twkIdx = 0;
      let tiuIdx = 0;

      const answerRows = SEED_QUESTIONS.map((q) => {
        let selected = q.options[0];
        if (q.category === "TWK") {
          const correct = q.options.find((o) => o.score === 5)!;
          const wrong = q.options.find((o) => o.score === 0)!;
          selected = twkIdx < run.twkCorrect ? correct : wrong;
          twkIdx++;
          twk += selected.score;
        } else if (q.category === "TIU") {
          const correct = q.options.find((o) => o.score === 5)!;
          const wrong = q.options.find((o) => o.score === 0)!;
          selected = tiuIdx < run.tiuCorrect ? correct : wrong;
          tiuIdx++;
          tiu += selected.score;
        } else {
          selected =
            q.options.find((o) => o.score === run.tkpTargetScore) ??
            q.options[q.options.length - 1];
          tkp += selected.score;
        }
        return {
          attemptId: run.id,
          questionId: q.id,
          selectedOptionKey: selected.key,
          isDoubtful: false,
          earnedScore: selected.score,
        };
      });

      const evalResult = evaluatePassingGrade(
        { twkScore: twk, tiuScore: tiu, tkpScore: tkp },
        batch1,
      );

      await db
        .insert(examAttempts)
        .values({
          id: run.id,
          userId: u.id,
          packageId: batch1.id,
          mode: "tryout_skd",
          title: batch1.title,
          status: "submitted",
          startedAt,
          endsAt,
          submittedAt,
          cutoffTruncated: false,
          twkPassingGrade: batch1.twkPassingGrade,
          tiuPassingGrade: batch1.tiuPassingGrade,
          tkpPassingGrade: batch1.tkpPassingGrade,
          enableAntiCheat: true,
          maxTabSwitches: 5,
          questionSnapshot: snapshot,
          twkScore: evalResult.twkScore,
          tiuScore: evalResult.tiuScore,
          tkpScore: evalResult.tkpScore,
          totalScore: evalResult.totalScore,
          passedAll: evalResult.passedAll,
          tabSwitchCount: run.tabSwitchCount,
          flaggedCheat: run.tabSwitchCount > 5,
          antiCheatEvents:
            run.tabSwitchCount > 0
              ? Array.from({ length: run.tabSwitchCount }, (_, i) => ({
                  type: "visibility_hidden" as const,
                  at: new Date(startedAt.getTime() + (i + 1) * 2 * 60 * 1000).toISOString(),
                }))
              : [],
        })
        .onConflictDoNothing();

      await db.insert(attemptAnswers).values(answerRows).onConflictDoNothing();
    }
  }

  // Pastikan counter terlihat jelas
  const [{ count: qCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(questions);
  const [{ count: pCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(examPackages);

  console.log(`Seed selesai! Total soal: ${qCount}, total paket: ${pCount}.`);
}

seed()
  .catch((err) => {
    console.error("Gagal menjalankan seed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sqlClient.close();
  });
