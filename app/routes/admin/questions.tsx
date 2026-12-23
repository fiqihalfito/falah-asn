import { data, Form, Link, useSearchParams } from "react-router";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import type { Route } from "./+types/questions";
import { db } from "~/db";
import { questions } from "~/db/schema";
import { DIFFICULTY_LABELS, type QuestionCategory } from "~/lib/cpns-rules";
import { MathContent } from "~/components/math-content";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  DatabaseIcon,
  DownloadIcon,
  PencilIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Bank Soal — Admin Falah ASN" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const category = (url.searchParams.get("category") ?? "ALL") as QuestionCategory | "ALL";
  const q = (url.searchParams.get("q") ?? "").trim();

  const conditions = [];
  if (category === "TWK" || category === "TIU" || category === "TKP") {
    conditions.push(eq(questions.category, category));
  }
  if (q) {
    conditions.push(
      or(ilike(questions.stem, `%${q}%`), ilike(questions.subtopic, `%${q}%`)),
    );
  }

  const rows = await db
    .select()
    .from(questions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(questions.createdAt))
    .limit(200);

  return {
    category,
    q,
    rows: rows.map((r) => ({
      id: r.id,
      category: r.category,
      subtopic: r.subtopic,
      difficulty: r.difficulty,
      stem: r.stem,
      hasSvg: Boolean(r.stemSvg || r.options.some((o) => o.svg)),
      hasLatex: r.stem.includes("$") || r.options.some((o) => o.text.includes("$")),
      isActive: r.isActive,
    })),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!id) return data({ ok: false }, { status: 400 });

  if (intent === "delete") {
    await db.delete(questions).where(eq(questions.id, id));
    return data({ ok: true });
  }

  if (intent === "toggle_active") {
    const nextActive = String(formData.get("nextActive")) === "true";
    await db.update(questions).set({ isActive: nextActive }).where(eq(questions.id, id));
    return data({ ok: true });
  }

  return data({ ok: false }, { status: 400 });
}

export default function AdminQuestionsPage({ loaderData }: Route.ComponentProps) {
  const { category, q, rows } = loaderData;
  const [, setSearchParams] = useSearchParams();

  const updateCategory = (next: string) => {
    const params = new URLSearchParams();
    if (next !== "ALL") params.set("category", next);
    if (q) params.set("q", q);
    setSearchParams(params);
  };

  const buildExportHref = (format: "json" | "csv") => {
    const params = new URLSearchParams();
    params.set("format", format);
    if (category !== "ALL") params.set("category", category);
    if (q) params.set("q", q);
    return `/admin/questions/export?${params.toString()}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Bank Soal CPNS</h1>
          <p className="text-sm text-muted-foreground">
            Menampilkan {rows.length} soal. Mendukung teks Markdown, rumus LaTeX, dan SVG figural.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            render={<a href={buildExportHref("json")} download />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            Ekspor JSON
          </Button>
          <Button
            variant="outline"
            render={<a href={buildExportHref("csv")} download />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            Ekspor CSV
          </Button>
          <Button
            render={<Link to="/admin/questions/import" />}
            nativeButton={false}
          >
            <SparklesIcon data-icon="inline-start" />
            Impor &amp; Review AI
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <ToggleGroup
            value={[category]}
            onValueChange={(v) => v[0] && updateCategory(v[0])}
            variant="outline"
            size="sm"
            spacing={1}
            aria-label="Filter kategori soal"
          >
            {(["ALL", "TWK", "TIU", "TKP"] as const).map((cat) => (
              <ToggleGroupItem
                key={cat}
                value={cat}
                className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:aria-pressed:bg-primary/90"
              >
                {cat === "ALL" ? "Semua" : cat}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Form method="get" className="sm:w-72">
            {category !== "ALL" && (
              <input type="hidden" name="category" value={category} />
            )}
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                name="q"
                defaultValue={q}
                placeholder="Cari subtopik atau isi soal..."
              />
            </InputGroup>
          </Form>
        </CardHeader>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <DatabaseIcon />
                </EmptyMedia>
                <EmptyTitle>Belum Ada Soal</EmptyTitle>
                <EmptyDescription>
                  Impor soal dari output AI (JSON/CSV), tinjau hasilnya, lalu simpan ke Bank Soal.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button render={<Link to="/admin/questions/import" />} nativeButton={false}>
                  <SparklesIcon data-icon="inline-start" />
                  Impor &amp; Review AI
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kategori</TableHead>
                  <TableHead>Pertanyaan</TableHead>
                  <TableHead>Format</TableHead>
                  <TableHead>Kesulitan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <Badge variant="secondary" className="w-fit">
                          {r.category}
                        </Badge>
                        <span className="max-w-36 truncate text-xs text-muted-foreground">
                          {r.subtopic}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-md">
                      <div className="line-clamp-2 text-sm">
                        <MathContent content={r.stem} inline />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {r.hasLatex && <Badge variant="outline">LaTeX</Badge>}
                        {r.hasSvg && <Badge variant="outline">SVG</Badge>}
                        {!r.hasLatex && !r.hasSvg && (
                          <span className="text-xs text-muted-foreground">Teks</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{DIFFICULTY_LABELS[r.difficulty]}</Badge>
                    </TableCell>
                    <TableCell>
                      <Form method="post">
                        <input type="hidden" name="intent" value="toggle_active" />
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="nextActive" value={String(!r.isActive)} />
                        <Button
                          type="submit"
                          size="xs"
                          variant={r.isActive ? "secondary" : "outline"}
                        >
                          {r.isActive ? "Aktif" : "Nonaktif"}
                        </Button>
                      </Form>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          render={<Link to={`/admin/questions/${r.id}/edit`} />}
                          nativeButton={false}
                          aria-label="Edit soal"
                        >
                          <PencilIcon />
                        </Button>
                        <Form method="post">
                          <input type="hidden" name="intent" value="delete" />
                          <input type="hidden" name="id" value={r.id} />
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Hapus soal"
                          >
                            <Trash2Icon className="text-destructive" />
                          </Button>
                        </Form>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
