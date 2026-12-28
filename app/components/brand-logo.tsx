import { useId } from "react";
import { cn } from "cn";

const COMPASS_ARROW_MARK_PATH = "M32 17 L42 35.5 L32 31 L22 35.5 Z";
const COMPASS_ARROW_BADGE_PATH = "M32 17.5 L41.5 35.5 L32 31.2 L22.5 35.5 Z";

export interface BrandMarkProps {
  /** "badge" renders the white+gold Kompas Presisi (Rub’ al-Hizb) inside a rounded Civic Teal app icon; "mark" renders the freestanding color mark. */
  variant?: "badge" | "mark";
  className?: string;
}

export function BrandMark({ variant = "badge", className }: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");

  if (variant === "mark") {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={cn("size-8 shrink-0", className)}
      >
        <defs>
          <linearGradient
            id={`${uid}-back`}
            x1="13"
            y1="13"
            x2="51"
            y2="51"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" className="[stop-color:#0E786E] dark:[stop-color:#2BB8A6]" />
            <stop offset="100%" className="[stop-color:#095C54] dark:[stop-color:#178F82]" />
          </linearGradient>
          <linearGradient
            id={`${uid}-front`}
            x1="13"
            y1="13"
            x2="51"
            y2="51"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" className="[stop-color:#2BB8A6] dark:[stop-color:#5CE0CF]" />
            <stop offset="100%" className="[stop-color:#0E786E] dark:[stop-color:#21A393]" />
          </linearGradient>
        </defs>
        <rect x="13" y="13" width="38" height="38" rx="7.5" fill={`url(#${uid}-back)`} />
        <rect
          x="13"
          y="13"
          width="38"
          height="38"
          rx="7.5"
          transform="rotate(45 32 32)"
          fill={`url(#${uid}-front)`}
        />
        <path d={COMPASS_ARROW_MARK_PATH} className="fill-background" />
        <rect
          x="28.3"
          y="37.3"
          width="7.4"
          height="7.4"
          rx="1.6"
          transform="rotate(45 32 41)"
          className="fill-[#DFAA44] dark:fill-[#E7BA5E]"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className={cn("size-8 shrink-0 drop-shadow-2xs", className)}
    >
      <defs>
        <linearGradient
          id={`${uid}-bg`}
          x1="0"
          y1="0"
          x2="96"
          y2="96"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#11877C" />
          <stop offset="100%" stopColor="#0A5E56" />
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="22" fill={`url(#${uid}-bg)`} />
      <g transform="translate(16, 16)">
        <rect x="13" y="13" width="38" height="38" rx="7.5" fill="#FFFFFF" fillOpacity="0.28" />
        <rect
          x="13"
          y="13"
          width="38"
          height="38"
          rx="7.5"
          transform="rotate(45 32 32)"
          fill="#FFFFFF"
        />
        <path d={COMPASS_ARROW_BADGE_PATH} fill="#0E786E" />
        <rect
          x="28.4"
          y="37.4"
          width="7.2"
          height="7.2"
          rx="1.5"
          transform="rotate(45 32 41)"
          fill="#E7BA5E"
        />
      </g>
    </svg>
  );
}

export interface BrandLogoProps {
  className?: string;
  markVariant?: "badge" | "mark";
  showTagline?: boolean;
  iconOnly?: boolean;
  size?: "sm" | "md" | "lg";
}

export function BrandLogo({
  className,
  markVariant = "badge",
  showTagline = true,
  iconOnly = false,
  size = "md",
}: BrandLogoProps) {
  const iconSize =
    size === "sm" ? "size-7" : size === "lg" ? "size-10" : "size-8.5";
  const titleSize =
    size === "sm" ? "text-sm" : size === "lg" ? "text-lg" : "text-[15px]";
  const taglineSize =
    size === "sm" ? "text-[10px]" : size === "lg" ? "text-xs" : "text-[10.5px]";

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <BrandMark variant={markVariant} className={iconSize} />
      {!iconOnly && (
        <span className="flex flex-col leading-none group-data-[collapsible=icon]:hidden">
          <span
            className={cn(
              "font-semibold tracking-tight text-foreground",
              titleSize,
            )}
          >
            Falah ASN
          </span>
          {showTagline && (
            <span
              className={cn(
                "mt-0.5 font-medium tracking-[0.06em] text-muted-foreground uppercase",
                taglineSize,
              )}
            >
              Simulasi CAT CPNS
            </span>
          )}
        </span>
      )}
    </span>
  );
}
