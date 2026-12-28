import katex from "katex";
import "katex/dist/katex.min.css";
import { cn } from "cn";

type MathContentProps = {
  content: string;
  className?: string;
  inline?: boolean;
};

type Token =
  | { kind: "text"; value: string }
  | { kind: "bold"; value: string }
  | { kind: "italic"; value: string }
  | { kind: "code"; value: string }
  | { kind: "math-inline"; value: string }
  | { kind: "math-block"; value: string };

function tokenizeInline(line: string): Token[] {
  const tokens: Token[] = [];
  // Urutan prioritas: $$...$$, $...$, `...`, **...**, *...*
  const regex =
    /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|`([^`\n]+?)`|\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: "text", value: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: "math-block", value: match[1].trim() });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: "math-inline", value: match[2].trim() });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: "code", value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: "bold", value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ kind: "italic", value: match[5] });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < line.length) {
    tokens.push({ kind: "text", value: line.slice(lastIdx) });
  }
  return tokens;
}

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false, // Penting: cegah perintah HTML/link berbahaya dalam LaTeX
    });
  } catch {
    return expr;
  }
}

function renderTokens(tokens: Token[], keyPrefix: string) {
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (tok.kind) {
      case "math-block":
        return (
          <span
            key={key}
            className="my-2 block w-full overflow-x-auto rounded-lg bg-muted/50 px-4 py-3 text-center"
            dangerouslySetInnerHTML={{ __html: renderLatex(tok.value, true) }}
          />
        );
      case "math-inline":
        return (
          <span
            key={key}
            dangerouslySetInnerHTML={{ __html: renderLatex(tok.value, false) }}
          />
        );
      case "bold":
        return (
          <strong key={key} className="font-semibold text-foreground">
            {tok.value}
          </strong>
        );
      case "italic":
        return (
          <em key={key} className="italic">
            {tok.value}
          </em>
        );
      case "code":
        return (
          <code
            key={key}
            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]"
          >
            {tok.value}
          </code>
        );
      default:
        return <span key={key}>{tok.value}</span>;
    }
  });
}

/**
 * Merender teks soal/opsi/pembahasan dengan dukungan Markdown ringan + rumus LaTeX (KaTeX).
 * Aman XSS: teks di-render sebagai React text node dan KaTeX dijalankan dengan trust: false.
 */
export function MathContent({ content, className, inline = false }: MathContentProps) {
  if (!content) return null;

  if (inline) {
    return (
      <span className={cn("leading-relaxed", className)}>
        {renderTokens(tokenizeInline(content), "inl")}
      </span>
    );
  }

  // Pisahkan paragraf ganda dengan tetap menjaga block math $$...$$ utuh
  const blocks = content.replace(/\r\n/g, "\n").split(/\n{2,}/);

  return (
    <div className={cn("flex flex-col gap-3 leading-relaxed", className)}>
      {blocks.map((block, bIdx) => {
        const trimmed = block.trim();
        if (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length > 4) {
          const expr = trimmed.slice(2, -2).trim();
          return (
            <div
              key={`b-${bIdx}`}
              className="my-1 w-full overflow-x-auto rounded-lg bg-muted/50 px-4 py-3 text-center"
              dangerouslySetInnerHTML={{ __html: renderLatex(expr, true) }}
            />
          );
        }

        const lines = block.split("\n");
        return (
          <p key={`b-${bIdx}`} className="m-0">
            {lines.map((line, lIdx) => (
              <span key={`l-${bIdx}-${lIdx}`}>
                {renderTokens(tokenizeInline(line), `t-${bIdx}-${lIdx}`)}
                {lIdx < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
