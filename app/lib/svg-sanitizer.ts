/**
 * Sanitasi & validasi SVG 2 lapis untuk soal figural TIU.
 *
 * Lapis 1 (Server): Allowlist ketat tag & atribut geometris saat admin menyimpan / import soal.
 * Lapis 2 (Client): Native Sanitizer API (jika didukung) atau fallback DOMPurify di komponen <SafeSvg>.
 */

export const ALLOWED_SVG_TAGS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "clippath",
  "mask",
  "pattern",
  "lineargradient",
  "radialgradient",
  "stop",
  "marker",
  "title",
  "desc",
]);

export const FORBIDDEN_SVG_TAGS = [
  "script",
  "foreignObject",
  "iframe",
  "object",
  "embed",
  "applet",
  "link",
  "style",
  "meta",
  "audio",
  "video",
  "canvas",
  "animate",
  "animateTransform",
  "set",
  "image",
  "use",
];

export const ALLOWED_SVG_ATTRS = new Set([
  "xmlns",
  "viewbox",
  "width",
  "height",
  "preserveaspectratio",
  "class",
  "id",
  "role",
  "aria-label",
  "aria-hidden",
  "fill",
  "fill-opacity",
  "fill-rule",
  "clip-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-miterlimit",
  "opacity",
  "transform",
  "transform-origin",
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "dx",
  "dy",
  "points",
  "font-size",
  "font-family",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
  "letter-spacing",
  "clip-path",
  "mask",
  "marker-start",
  "marker-mid",
  "marker-end",
  "markerwidth",
  "markerheight",
  "refx",
  "refy",
  "orient",
  "markerunits",
  "patternunits",
  "patterntransform",
  "gradientunits",
  "gradienttransform",
  "offset",
  "stop-color",
  "stop-opacity",
  "spreadmethod",
]);

export type SvgValidationResult =
  | { valid: true; sanitized: string; warnings: string[] }
  | { valid: false; error: string };

const MAX_SVG_LENGTH = 50_000;

function stripCommentsAndDeclarations(input: string): string {
  return input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, "");
}

function isSafeAttrValue(name: string, value: string): boolean {
  const lowered = value.trim().toLowerCase();
  if (lowered.includes("javascript:") || lowered.includes("vbscript:") || lowered.includes("data:")) {
    return false;
  }
  if (lowered.includes("expression(") || lowered.includes("@import")) {
    return false;
  }
  // Hanya izinkan url(#id-lokal) untuk clip-path, mask, fill, stroke, marker
  if (lowered.includes("url(")) {
    const matches = lowered.match(/url\(([^)]+)\)/g) ?? [];
    for (const m of matches) {
      const inner = m.slice(4, -1).trim().replace(/^['"]|['"]$/g, "");
      if (!inner.startsWith("#")) return false;
    }
  }
  if (name === "style") return false;
  if (name.startsWith("on")) return false;
  return true;
}

/**
 * Validasi & sanitasi SVG murni berbasis allowlist (aman dijalankan di Bun server maupun test).
 */
export function sanitizeSvgServer(rawInput: string | null | undefined): SvgValidationResult {
  if (!rawInput || rawInput.trim() === "") {
    return { valid: true, sanitized: "", warnings: [] };
  }

  const trimmed = stripCommentsAndDeclarations(rawInput.trim());
  if (trimmed.length > MAX_SVG_LENGTH) {
    return {
      valid: false,
      error: `Ukuran SVG melebihi batas maksimal ${MAX_SVG_LENGTH.toLocaleString("id-ID")} karakter.`,
    };
  }

  // Pastikan root berupa elemen <svg ...>...</svg> tunggal
  if (!/^<svg\b[^>]*>[\s\S]*<\/svg>$/i.test(trimmed)) {
    return {
      valid: false,
      error: "Kode SVG harus dimulai dengan tag <svg ...> dan ditutup dengan </svg>.",
    };
  }

  // Cek cepat keberadaan tag terlarang berbahaya
  for (const tag of FORBIDDEN_SVG_TAGS) {
    const forbiddenRegex = new RegExp(`<\\/?${tag}\\b`, "i");
    if (forbiddenRegex.test(trimmed)) {
      return {
        valid: false,
        error: `Tag SVG <${tag}> tidak diizinkan demi keamanan (pencegahan XSS).`,
      };
    }
  }

  const warnings: string[] = [];

  // Parse setiap tag secara konservatif dengan allowlist tag & atribut
  const sanitized = trimmed.replace(
    /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g,
    (fullMatch, slash: string, rawTagName: string, rawAttrs: string, selfClose: string) => {
      const tagLower = rawTagName.toLowerCase();
      if (!ALLOWED_SVG_TAGS.has(tagLower)) {
        warnings.push(`Tag <${rawTagName}> dihapus karena tidak termasuk allowlist.`);
        return "";
      }

      if (slash === "/") {
        return `</${rawTagName}>`;
      }

      const safeAttrs: string[] = [];
      let hasDangerousAttr = false;

      const attrRegex =
        /([a-zA-Z_:][\w:.-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let match: RegExpExecArray | null;
      while ((match = attrRegex.exec(rawAttrs)) !== null) {
        const attrName = match[1];
        const attrLower = attrName.toLowerCase();
        const attrVal = match[2] ?? match[3] ?? match[4] ?? "";

        if (attrLower.startsWith("on") || attrLower === "href" || attrLower === "xlink:href") {
          hasDangerousAttr = true;
          warnings.push(`Atribut ${attrName} dihapus demi keamanan.`);
          continue;
        }
        if (!ALLOWED_SVG_ATTRS.has(attrLower)) {
          warnings.push(`Atribut ${attrName} pada <${rawTagName}> dihapus.`);
          continue;
        }
        if (!isSafeAttrValue(attrLower, attrVal)) {
          hasDangerousAttr = true;
          warnings.push(`Nilai atribut ${attrName} pada <${rawTagName}> tidak aman dan dihapus.`);
          continue;
        }

        const escaped = attrVal.replace(/"/g, "&quot;");
        safeAttrs.push(`${attrName}="${escaped}"`);
      }

      const attrStr = safeAttrs.length > 0 ? ` ${safeAttrs.join(" ")}` : "";
      const closeStr = selfClose === "/" ? " /" : "";
      return `<${rawTagName}${attrStr}${closeStr}>`;
    },
  );

  // Pastikan masih tidak mengandung pola berbahaya setelah parsing
  if (/javascript:|vbscript:|on[a-z]+\s*=/i.test(sanitized)) {
    return {
      valid: false,
      error: "SVG masih mengandung pola skrip/event handler yang tidak diizinkan.",
    };
  }

  return { valid: true, sanitized, warnings };
}
