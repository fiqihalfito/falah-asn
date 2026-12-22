import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { eq } from "drizzle-orm";
import type { Route } from "./+types/question-editor";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { questions, type QuestionOption } from "~/db/schema";
import { validateSingleQuestionInput } from "~/lib/question-import.server";
import {
  CPNS_SUBTOPICS,
  OPTION_KEYS,
  type OptionKey,
  type QuestionCategory,
  type QuestionDifficulty,
} from "~/lib/cpns-rules";
import { MathContent } from "~/components/math-content";
import { SafeSvg } from "~/components/safe-svg";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { AlertCircleIcon, ArrowLeftIcon, SaveIcon } from "lucide-react";

export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  return [{ title: `${loaderData?.existing ? "Edit Soal" : "Tambah Soal"} — Admin Falah ASN` }];
}

export async function loader({ params }: Route.LoaderArgs) {
  if (!params.id) {
    return { existing: null };
  }
  const existing = await db.query.questions.findFirst({ where: { id: params.id } });
  if (!existing) {
    throw data("Soal tidak ditemukan.", { status: 404 });
  }
  return { existing };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const formData = await request.formData();

  const category = String(formData.get("category") ?? "TWK") as QuestionCategory;
  const subtopic = String(formData.get("subtopic") ?? "").trim();
  const difficulty = String(formData.get("difficulty") ?? "sedang") as QuestionDifficulty;
  const stem = String(formData.get("stem") ?? "");
  const stemSvg = String(formData.get("stemSvg") ?? "").trim() || null;
  const stemImageUrl = String(formData.get("stemImageUrl") ?? "").trim() || null;
  const explanation = String(formData.get("explanation") ?? "");
  const explanationSvg = String(formData.get("explanationSvg") ?? "").trim() || null;

  const options = OPTION_KEYS.map((key) => ({
    key,
    text: String(formData.get(`opt_text_${key}`) ?? ""),
    svg: String(formData.get(`opt_svg_${key}`) ?? "").trim() || null,
    imageUrl: null,
    score: Number(formData.get(`opt_score_${key}`) ?? 0),
  }));

  const validated = validateSingleQuestionInput({
    category,
    subtopic,
    difficulty,
    stem,
    stemSvg,
    stemImageUrl,
    options,
    explanation,
    explanationSvg,
  });

  if (!validated.isValid) {
    return data({ errors: validated.errors }, { status: 400 });
  }

  if (params.id) {
    await db
      .update(questions)
      .set({
        category: validated.category,
        subtopic: validated.subtopic,
        difficulty: validated.difficulty,
        stem: validated.stem,
        stemSvg: validated.stemSvg,
        stemImageUrl: validated.stemImageUrl,
        options: validated.options,
        explanation: validated.explanation,
        explanationSvg: validated.explanationSvg,
      })
      .where(eq(questions.id, params.id));
  } else {
    await db.insert(questions).values({
      category: validated.category,
      subtopic: validated.subtopic,
      difficulty: validated.difficulty,
      stem: validated.stem,
      stemSvg: validated.stemSvg,
      stemImageUrl: validated.stemImageUrl,
      options: validated.options,
      explanation: validated.explanation,
      explanationSvg: validated.explanationSvg,
      createdById: user.id,
      isActive: true,
    });
  }

  return redirect("/admin/questions");
}

function defaultOptions(cat: QuestionCategory): QuestionOption[] {
  return OPTION_KEYS.map((key, idx) => ({
    key,
    text: "",
    svg: "",
    imageUrl: null,
    score: cat === "TKP" ? idx + 1 : idx === 0 ? 5 : 0,
  }));
}

export default function QuestionEditorPage({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { existing } = loaderData;
  const navigation = useNavigation();
  const isSaving = navigation.state === "submitting";

  const [category, setCategory] = useState<QuestionCategory>(existing?.category ?? "TWK");
  const [subtopic, setSubtopic] = useState(
    existing?.subtopic ?? CPNS_SUBTOPICS[existing?.category ?? "TWK"][0],
  );
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>(
    existing?.difficulty ?? "sedang",
  );
  const [stem, setStem] = useState(existing?.stem ?? "");
  const [stemSvg, setStemSvg] = useState(existing?.stemSvg ?? "");
  const [stemImageUrl, setStemImageUrl] = useState(existing?.stemImageUrl ?? "");
  const [explanation, setExplanation] = useState(existing?.explanation ?? "");
  const [explanationSvg, setExplanationSvg] = useState(existing?.explanationSvg ?? "");
  const [options, setOptions] = useState<QuestionOption[]>(
    existing?.options ?? defaultOptions("TWK"),
  );

  const categoryItems = [
    { label: "TWK — Wawasan Kebangsaan", value: "TWK" },
    { label: "TIU — Intelegensia Umum", value: "TIU" },
    { label: "TKP — Karakteristik Pribadi", value: "TKP" },
  ];
  const subtopicItems = CPNS_SUBTOPICS[category].map((s) => ({ label: s, value: s }));
  const difficultyItems = [
    { label: "Mudah", value: "mudah" },
    { label: "Sedang", value: "sedang" },
    { label: "Sulit", value: "sulit" },
  ];

  const handleCategoryChange = (next: QuestionCategory) => {
    setCategory(next);
    setSubtopic(CPNS_SUBTOPICS[next][0]);
    if (!existing) {
      setOptions(defaultOptions(next));
    }
  };

  const updateOption = (key: OptionKey, patch: Partial<QuestionOption>) => {
    setOptions((prev) => prev.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          render={<Link to="/admin/questions" />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          Kembali ke Bank Soal
        </Button>
      </div>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {existing ? "Edit Soal" : "Tambah Soal Baru"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Tulis rumus dengan LaTeX (<code>$...$</code> atau <code>$$...$$</code>) dan gambar figural dengan kode <code>&lt;svg&gt;</code>. Pratinjau langsung diperbarui di sisi kanan.
        </p>
      </div>

      {actionData?.errors && actionData.errors.length > 0 && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Validasi Soal Gagal</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {actionData.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Form */}
        <Form method="post" className="xl:col-span-7">
          <input type="hidden" name="category" value={category} />
          <input type="hidden" name="subtopic" value={subtopic} />
          <input type="hidden" name="difficulty" value={difficulty} />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Formulir Konten Soal</CardTitle>
              <CardDescription>
                {category === "TKP"
                  ? "Aturan TKP: bobot setiap opsi wajib unik 1, 2, 3, 4, dan 5."
                  : `Aturan ${category}: tepat 1 opsi benar (+5) dan 4 opsi salah (0).`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Field>
                    <FieldLabel>Kategori</FieldLabel>
                    <Select
                      items={categoryItems}
                      value={category}
                      onValueChange={(v) => handleCategoryChange((v as QuestionCategory) ?? "TWK")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {categoryItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Subtopik</FieldLabel>
                    <Select
                      items={subtopicItems}
                      value={subtopic}
                      onValueChange={(v) => v && setSubtopic(v)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {subtopicItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Kesulitan</FieldLabel>
                    <Select
                      items={difficultyItems}
                      value={difficulty}
                      onValueChange={(v) =>
                        setDifficulty((v as QuestionDifficulty) ?? "sedang")
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {difficultyItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="stem">Pertanyaan (Markdown + LaTeX)</FieldLabel>
                  <Textarea
                    id="stem"
                    name="stem"
                    rows={4}
                    required
                    value={stem}
                    onChange={(e) => setStem(e.target.value)}
                    placeholder="Contoh: Tentukan hasil dari $$\frac{3}{4} + \frac{1}{2}$$ ..."
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="stemSvg">Kode SVG Figural (Opsional, disanitasi otomatis)</FieldLabel>
                  <Textarea
                    id="stemSvg"
                    name="stemSvg"
                    rows={4}
                    value={stemSvg}
                    onChange={(e) => setStemSvg(e.target.value)}
                    placeholder='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80">...</svg>'
                    className="font-mono text-xs"
                  />
                  <FieldDescription>
                    Gunakan <code>currentColor</code> pada fill/stroke agar otomatis adaptif mode gelap.
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel htmlFor="stemImageUrl">URL Gambar Cadangan (Opsional)</FieldLabel>
                  <Input
                    id="stemImageUrl"
                    name="stemImageUrl"
                    value={stemImageUrl}
                    onChange={(e) => setStemImageUrl(e.target.value)}
                    placeholder="https://... (hanya jika tidak praktis dibuat SVG)"
                  />
                </Field>

                <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4">
                  <span className="text-sm font-medium">Pilihan Jawaban (A–E) &amp; Bobot</span>
                  {options.map((opt) => (
                    <div key={opt.key} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="w-8 justify-center">
                          {opt.key}
                        </Badge>
                        <Input
                          name={`opt_text_${opt.key}`}
                          required
                          value={opt.text}
                          onChange={(e) => updateOption(opt.key, { text: e.target.value })}
                          placeholder={`Teks pilihan ${opt.key} (mendukung LaTeX)`}
                          className="flex-1"
                        />
                        <Input
                          name={`opt_score_${opt.key}`}
                          type="number"
                          min={0}
                          max={5}
                          required
                          value={opt.score}
                          onChange={(e) =>
                            updateOption(opt.key, { score: Number(e.target.value) })
                          }
                          className="w-20 text-center tabular-nums"
                          aria-label={`Skor opsi ${opt.key}`}
                        />
                      </div>
                      <Textarea
                        name={`opt_svg_${opt.key}`}
                        rows={2}
                        value={opt.svg ?? ""}
                        onChange={(e) => updateOption(opt.key, { svg: e.target.value })}
                        placeholder={`SVG opsi ${opt.key} (opsional untuk figural)`}
                        className="font-mono text-xs"
                      />
                    </div>
                  ))}
                </div>

                <Field>
                  <FieldLabel htmlFor="explanation">Pembahasan (Markdown + LaTeX)</FieldLabel>
                  <Textarea
                    id="explanation"
                    name="explanation"
                    rows={4}
                    required
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Jelaskan langkah penyelesaian soal secara jelas..."
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="explanationSvg">SVG Pembahasan (Opsional)</FieldLabel>
                  <Textarea
                    id="explanationSvg"
                    name="explanationSvg"
                    rows={2}
                    value={explanationSvg}
                    onChange={(e) => setExplanationSvg(e.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    type="button"
                    render={<Link to="/admin/questions" />}
                    nativeButton={false}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={isSaving}>
                    {isSaving ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <SaveIcon data-icon="inline-start" />
                    )}
                    {isSaving ? "Menyimpan..." : "Simpan Soal"}
                  </Button>
                </div>
              </FieldGroup>
            </CardContent>
          </Card>
        </Form>

        {/* Right: Sticky Live Preview */}
        <div className="xl:col-span-5">
          <div className="sticky top-20 flex flex-col gap-4">
            <Card>
              <CardHeader className="border-b pb-3">
                <div className="flex items-center gap-2">
                  <Badge>{category}</Badge>
                  <Badge variant="outline">{subtopic}</Badge>
                </div>
                <CardTitle className="pt-1 text-base">Pratinjau Tampilan Peserta</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-4">
                <div className="text-sm">
                  {stem ? (
                    <MathContent content={stem} />
                  ) : (
                    <p className="text-muted-foreground">Ketik pertanyaan di sebelah kiri...</p>
                  )}
                </div>

                {stemSvg.trim() && (
                  <div className="rounded-lg border bg-background p-3">
                    <SafeSvg svg={stemSvg} label="Pratinjau SVG soal" />
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  {options.map((opt) => (
                    <div
                      key={opt.key}
                      className="flex items-start justify-between gap-2 rounded-lg border bg-background p-2.5 text-sm"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded border bg-card text-xs font-semibold">
                          {opt.key}
                        </span>
                        <div className="flex flex-col gap-1">
                          {opt.svg?.trim() && (
                            <SafeSvg svg={opt.svg} className="w-fit max-w-20" />
                          )}
                          <MathContent content={opt.text || "..."} inline />
                        </div>
                      </div>
                      <Badge variant="secondary" className="tabular-nums">
                        +{opt.score}
                      </Badge>
                    </div>
                  ))}
                </div>

                {explanation && (
                  <div className="rounded-lg border border-primary/20 bg-accent/40 p-3 text-xs">
                    <p className="mb-1 font-semibold">Pembahasan</p>
                    <MathContent content={explanation} />
                    {explanationSvg.trim() && (
                      <div className="mt-2 rounded border bg-background p-2">
                        <SafeSvg svg={explanationSvg} />
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
