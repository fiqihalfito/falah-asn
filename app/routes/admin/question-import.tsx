import { useState } from "react";
import { data, Form, Link, useNavigation } from "react-router";
import type { Route } from "./+types/question-import";
import { userContext } from "~/context.server";
import { db } from "~/db";
import { questions } from "~/db/schema";
import {
  parseQuestionsImportContent,
  type ValidatedImportRow,
} from "~/lib/question-import.server";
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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  DownloadIcon,
  EyeIcon,
  UploadIcon,
} from "lucide-react";

export function meta(): Route.MetaDescriptors {
  return [{ title: "Impor Soal CSV / JSON — Admin Falah ASN" }];
}

type ActionResult =
  | { kind: "preview"; format: "csv" | "json"; content: string; rows: ValidatedImportRow[]; parseError?: string }
  | { kind: "imported"; insertedCount: number; skippedCount: number };

export async function action({ request, context }: Route.ActionArgs) {
  const user = context.get(userContext)!;
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "preview");
  const format = (formData.get("format") === "json" ? "json" : "csv") as "csv" | "json";

  let content = String(formData.get("content") ?? "");
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    content = await file.text();
  }

  const parsed = parseQuestionsImportContent(content, format);

  if (intent === "commit" && !parsed.parseError) {
    const validRows = parsed.rows.filter((r) => r.isValid);
    if (validRows.length > 0) {
      await db.insert(questions).values(
        validRows.map((r) => ({
          category: r.category,
          subtopic: r.subtopic,
          difficulty: r.difficulty,
          stem: r.stem,
          stemSvg: r.stemSvg,
          stemImageUrl: r.stemImageUrl,
          options: r.options,
          explanation: r.explanation,
          explanationSvg: r.explanationSvg,
          createdById: user.id,
          isActive: true,
        })),
      );
    }
    return data<ActionResult>({
      kind: "imported",
      insertedCount: validRows.length,
      skippedCount: parsed.rows.length - validRows.length,
    });
  }

  return data<ActionResult>({
    kind: "preview",
    format,
    content,
    rows: parsed.rows,
    parseError: parsed.parseError,
  });
}

export default function QuestionImportPage({ actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const isBusy = navigation.state === "submitting";
  const [format, setFormat] = useState<"csv" | "json">(
    actionData?.kind === "preview" ? actionData.format : "csv",
  );
  const [content, setContent] = useState(
    actionData?.kind === "preview" ? actionData.content : "",
  );

  const previewRows = actionData?.kind === "preview" ? actionData.rows : [];
  const validCount = previewRows.filter((r) => r.isValid).length;
  const invalidCount = previewRows.length - validCount;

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

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Impor Soal Massal</h1>
          <p className="text-sm text-muted-foreground">
            Unggah file CSV atau JSON berisi soal, rumus LaTeX, dan SVG figural. Sistem melakukan <em>dry-run</em> validasi &amp; sanitasi SVG sebelum menyimpan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<a href="/templates/contoh-import-soal.csv" download />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            Template CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            render={<a href="/templates/contoh-import-soal.json" download />}
            nativeButton={false}
          >
            <DownloadIcon data-icon="inline-start" />
            Template JSON
          </Button>
        </div>
      </div>

      {actionData?.kind === "imported" && (
        <Alert className="border-success/50 bg-success/10">
          <CheckCircle2Icon className="text-success" />
          <AlertTitle>Impor Selesai!</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Berhasil mengimpor <strong>{actionData.insertedCount}</strong> soal valid ke bank soal
              {actionData.skippedCount > 0 && ` (${actionData.skippedCount} baris invalid dilewati)`}.
            </span>
            <Button
              size="sm"
              render={<Link to="/admin/questions" />}
              nativeButton={false}
            >
              Lihat Bank Soal
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {actionData?.kind === "preview" && actionData.parseError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Gagal Membaca File</AlertTitle>
          <AlertDescription>{actionData.parseError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <Form method="post" encType="multipart/form-data">
          <input type="hidden" name="format" value={format} />
          <CardHeader>
            <CardTitle className="text-base">Pilih Sumber Data</CardTitle>
            <CardDescription>
              Anda dapat mengunggah file atau menempelkan teks CSV/JSON langsung di bawah ini.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel>Format File</FieldLabel>
                <ToggleGroup
                  spacing={2}
                  value={[format]}
                  onValueChange={(v) => v[0] && setFormat(v[0] as "csv" | "json")}
                >
                  <ToggleGroupItem value="csv">CSV (RFC-4180)</ToggleGroupItem>
                  <ToggleGroupItem value="json">JSON Array</ToggleGroupItem>
                </ToggleGroup>
              </Field>

              <Field>
                <FieldLabel htmlFor="import-file">Unggah File (.csv / .json)</FieldLabel>
                <Input
                  id="import-file"
                  type="file"
                  name="file"
                  accept={format === "csv" ? ".csv,text/csv" : ".json,application/json"}
                />
                <FieldDescription>
                  Jika file dipilih, isi file akan diprioritaskan dibanding kotak teks di bawah.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="import-content">Atau Tempel Konten Langsung</FieldLabel>
                <Textarea
                  id="import-content"
                  name="content"
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={
                    format === "csv"
                      ? "category,subtopic,difficulty,stem,stem_svg,option_a,score_a,..."
                      : '[{ "category": "TIU", "subtopic": "Numerik - Berhitung", ... }]'
                  }
                  className="font-mono text-xs"
                />
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end gap-2 border-t pt-4">
            <Button type="submit" name="intent" value="preview" disabled={isBusy}>
              {isBusy ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <EyeIcon data-icon="inline-start" />
              )}
              Pratinjau Validasi (Dry-Run)
            </Button>
          </CardFooter>
        </Form>
      </Card>

      {actionData?.kind === "preview" && previewRows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Hasil Validasi ({validCount} Valid · {invalidCount} Bermasalah)
              </CardTitle>
              <CardDescription>
                Hanya baris valid yang akan disimpan ke database. SVG berbahaya otomatis ditolak/disanitasi.
              </CardDescription>
            </div>
            <Form method="post">
              <input type="hidden" name="intent" value="commit" />
              <input type="hidden" name="format" value={actionData.format} />
              <input type="hidden" name="content" value={actionData.content} />
              <Button type="submit" disabled={validCount === 0 || isBusy}>
                {isBusy ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <UploadIcon data-icon="inline-start" />
                )}
                Impor {validCount} Soal Valid
              </Button>
            </Form>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Baris</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead>Pertanyaan</TableHead>
                  <TableHead>Status Validasi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewRows.map((row) => (
                  <TableRow key={row.rowNumber}>
                    <TableCell className="tabular-nums text-muted-foreground">
                      #{row.rowNumber}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{row.category}</Badge>
                      <div className="mt-1 text-xs text-muted-foreground">{row.subtopic}</div>
                    </TableCell>
                    <TableCell className="max-w-md">
                      <p className="line-clamp-2 text-sm">{row.stem || "-"}</p>
                    </TableCell>
                    <TableCell>
                      {row.isValid ? (
                        <div className="flex flex-col gap-1">
                          <Badge className="w-fit bg-success text-success-foreground">
                            Valid
                          </Badge>
                          {row.warnings.map((w) => (
                            <span key={w} className="text-[11px] text-warning-ink">
                              {w}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <Badge variant="destructive" className="w-fit">
                            Error
                          </Badge>
                          {row.errors.map((e) => (
                            <span key={e} className="text-[11px] text-destructive">
                              {e}
                            </span>
                          ))}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
