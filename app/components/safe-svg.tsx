import { useEffect, useMemo, useRef } from "react";
import { cn } from "cn";
import { sanitizeSvgServer } from "~/lib/svg-sanitizer";
import DOMPurify from "dompurify";

const SVG_ALLOWED_TAGS = [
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
  "clipPath",
  "mask",
  "pattern",
  "linearGradient",
  "radialGradient",
  "stop",
  "marker",
  "title",
  "desc",
];

type SafeSvgProps = {
  svg: string | null | undefined;
  className?: string;
  label?: string;
};

/**
 * Renderer SVG figural TIU aman (XSS defense-in-depth).
 * Lapis 1: Validasi allowlist murni (`sanitizeSvgServer`) — berjalan sinkron di server maupun client.
 * Lapis 2: Sanitasi ulang DOMPurify (profile SVG ketat) + inert `DOMParser` di browser.
 */
export function SafeSvg({ svg, className, label = "Ilustrasi figural soal" }: SafeSvgProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const serverCheck = useMemo(() => sanitizeSvgServer(svg), [svg]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (!serverCheck.valid || !serverCheck.sanitized) {
      el.replaceChildren();
      return;
    }

    const purified = DOMPurify.sanitize(serverCheck.sanitized, {
      USE_PROFILES: { svg: true },
      ALLOWED_TAGS: SVG_ALLOWED_TAGS,
      FORBID_TAGS: [
        "script",
        "foreignObject",
        "iframe",
        "object",
        "embed",
        "style",
        "use",
        "image",
      ],
      FORBID_ATTR: ["style", "href", "xlink:href"],
      ALLOW_ARIA_ATTR: true,
      ALLOW_DATA_ATTR: false,
    });

    const doc = new DOMParser().parseFromString(purified, "image/svg+xml");
    const svgEl = doc.documentElement;
    if (
      svgEl &&
      svgEl.tagName.toLowerCase() === "svg" &&
      !doc.querySelector("parsererror")
    ) {
      el.replaceChildren(document.importNode(svgEl, true));
    } else {
      el.replaceChildren();
    }
  }, [serverCheck]);

  if (!serverCheck.valid || !serverCheck.sanitized) return null;

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      className={cn(
        "exam-svg-frame flex items-center justify-center text-foreground",
        className,
      )}
    />
  );
}
