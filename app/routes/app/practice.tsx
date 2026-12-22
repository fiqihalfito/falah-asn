import { useState } from "react";
import { data, Form, redirect, useNavigation } from "react-router";
import { eq, sql } from "drizzle-orm";
import type { Route } from "./+types/practice";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { questions } from "~/db/schema";
import { startPracticeAttempt } from "~/lib/exam-engine.server";
import {
  CATEGORY_SHORT_DESC,
  CPNS_SUBTOPICS,
  type QuestionCategory,
  type QuestionDifficulty,
} from "~/lib/cpns-rules";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { AlertCircleIcon, PlayIcon, ShuffleIcon } from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Latihan Topik — Falah ASN" }];
}

export async function loader() {
  const counts = await db
    .select({
      category: questions.category,
      count: sql<number>`count(*)::int`,
    })
    .from(questions)
    .where(eq(questions.isActive, true))
    .groupBy(questions.category);

  const byCategory: Record<QuestionCategory, number> = { TWK: 0, TIU: 0, TKP: 0 };
  for (const c of counts) {
    byCategory[c.category] = c.count;
  }
  return { byCategory, total: byCategory.TWK + byCategory.TIU + byCategory.TKP };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const formData = await request.formData();

  const category = String(formData.get("category") ?? "ALL") as QuestionCategory | "ALL";
  const subtopic = String(formData.get("subtopic") ?? "ALL");
  const difficulty = String(formData.get("difficulty") ?? "ALL") as
    | QuestionDifficulty
    | "ALL";
  const count = Number(formData.get("count") ?? 10);
  const durationMinutes = Number(formData.get("durationMinutes") ?? 15);

  const result = await startPracticeAttempt({
    userId: user.id,
    category,
    subtopic,
    difficulty,
    count: Number.isFinite(count) ? count : 10,
    durationMinutes: Number.isFinite(durationMinutes) ? durationMinutes : 15,
  });

  if (!result.ok) {
    return data({ error: result.message }, { status: 400 });
  }

  return redirect(`/exam/${result.attemptId}`);
}

export default function PracticePage({ loaderData, actionData }: Route.ComponentProps) {
  const { byCategory, total } = loaderData;
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [category, setCategory] = useState<QuestionCategory | "ALL">("ALL");
  const [subtopic, setSubtopic] = useState("ALL");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty | "ALL">("ALL");
  const [count, setCount] = useState("10");
  const [duration, setDuration] = useState("15");

  const subtopicItems = [
    { label: "Semua Subtopik", value: "ALL" },
    ...(category === "ALL"
      ? []
      : CPNS_SUBTOPICS[category].map((s) => ({ label: s, value: s }))),
  ];

  const difficultyItems = [
    { label: "Semua Tingkat", value: "ALL" },
    { label: "Mudah", value: "mudah" },
    { label: "Sedang", value: "sedang" },
    { label: "Sulit", value: "sulit" },
  ];

  const availablePool = category === "ALL" ? total : byCategory[category];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="gap-1">
            <ShuffleIcon className="size-3" />
            Acak Bebas · Boleh Ulang
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Latihan per Kategori &amp; Topik
        </h1>
        <p className="text-sm text-muted-foreground">
          Soal diambil acak langsung dari bank soal (memprioritaskan yang belum pernah Anda kerjakan). Sesi latihan tidak masuk leaderboard dan pembahasannya langsung terbuka.
        </p>
      </div>

      {actionData?.error && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Membuat Sesi Latihan</AlertTitle>
          <AlertDescription>{actionData.error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {(["TWK", "TIU", "TKP"] as QuestionCategory[]).map((cat) => (
          <Card
            key={cat}
            className="cursor-pointer transition-colors hover:border-primary/50"
            onClick={() => {
              setCategory(cat);
              setSubtopic("ALL");
            }}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant={category === cat ? "default" : "outline"}>{cat}</Badge>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {byCategory[cat]} soal
                </span>
              </div>
              <CardDescription className="pt-1 text-xs">
                {CATEGORY_SHORT_DESC[cat]}
              </CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <Form method="post">
          <input type="hidden" name="category" value={category} />
          <input type="hidden" name="subtopic" value={subtopic} />
          <input type="hidden" name="difficulty" value={difficulty} />
          <input type="hidden" name="count" value={count} />
          <input type="hidden" name="durationMinutes" value={duration} />

          <CardHeader>
            <CardTitle>Atur Paket Latihan</CardTitle>
            <CardDescription>
              Tersedia <strong className="tabular-nums text-foreground">{availablePool}</strong> soal aktif pada kategori terpilih.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel>Kategori Materi</FieldLabel>
                <ToggleGroup
                  spacing={2}
                  value={[category]}
                  onValueChange={(vals) => {
                    const next = (vals[0] as QuestionCategory | "ALL") || "ALL";
                    setCategory(next);
                    setSubtopic("ALL");
                  }}
                >
                  <ToggleGroupItem value="ALL">Campuran ({total})</ToggleGroupItem>
                  <ToggleGroupItem value="TWK">TWK ({byCategory.TWK})</ToggleGroupItem>
                  <ToggleGroupItem value="TIU">TIU ({byCategory.TIU})</ToggleGroupItem>
                  <ToggleGroupItem value="TKP">TKP ({byCategory.TKP})</ToggleGroupItem>
                </ToggleGroup>
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="practice-subtopic">Subtopik Spesifik</FieldLabel>
                  <Select
                    items={subtopicItems}
                    value={subtopic}
                    disabled={category === "ALL"}
                    onValueChange={(v) => setSubtopic(v ?? "ALL")}
                  >
                    <SelectTrigger id="practice-subtopic" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {subtopicItems.map((it) => (
                          <SelectItem key={it.value} value={it.value}>
                            {it.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="practice-difficulty">Tingkat Kesulitan</FieldLabel>
                  <Select
                    items={difficultyItems}
                    value={difficulty}
                    onValueChange={(v) =>
                      setDifficulty((v as QuestionDifficulty | "ALL") ?? "ALL")
                    }
                  >
                    <SelectTrigger id="practice-difficulty" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {difficultyItems.map((it) => (
                          <SelectItem key={it.value} value={it.value}>
                            {it.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Jumlah Soal</FieldLabel>
                  <ToggleGroup
                    spacing={2}
                    value={[count]}
                    onValueChange={(v) => v[0] && setCount(v[0])}
                  >
                    <ToggleGroupItem value="5">5</ToggleGroupItem>
                    <ToggleGroupItem value="10">10</ToggleGroupItem>
                    <ToggleGroupItem value="15">15</ToggleGroupItem>
                    <ToggleGroupItem value="20">20</ToggleGroupItem>
                    <ToggleGroupItem value="30">30</ToggleGroupItem>
                  </ToggleGroup>
                </Field>

                <Field>
                  <FieldLabel>Durasi (Menit)</FieldLabel>
                  <ToggleGroup
                    spacing={2}
                    value={[duration]}
                    onValueChange={(v) => v[0] && setDuration(v[0])}
                  >
                    <ToggleGroupItem value="10">10 mnt</ToggleGroupItem>
                    <ToggleGroupItem value="15">15 mnt</ToggleGroupItem>
                    <ToggleGroupItem value="25">25 mnt</ToggleGroupItem>
                    <ToggleGroupItem value="40">40 mnt</ToggleGroupItem>
                  </ToggleGroup>
                </Field>
              </div>
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end border-t pt-5">
            <Button size="lg" type="submit" disabled={isSubmitting || availablePool === 0}>
              {isSubmitting ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlayIcon data-icon="inline-start" />
              )}
              {isSubmitting ? "Mengacak Soal..." : "Mulai Sesi Latihan"}
            </Button>
          </CardFooter>
        </Form>
      </Card>
    </div>
  );
}
