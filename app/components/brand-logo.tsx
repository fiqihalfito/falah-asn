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

const BRAND_LOGO_SIZES = {
  sm: {
    rootGap: "gap-2",
    icon: "size-7",
    stackGap: "gap-[2px]",
    title: "text-[15px]",
    taglineGap: "gap-1.5",
    goldBar: "h-[1.5px] w-2.5",
    tagline: "text-[8.5px] tracking-[0.13em]",
  },
  md: {
    rootGap: "gap-2.5",
    icon: "size-8.5",
    stackGap: "gap-[3px]",
    title: "text-[18px]",
    taglineGap: "gap-1.5",
    goldBar: "h-[2px] w-3",
    tagline: "text-[9px] tracking-[0.14em]",
  },
  lg: {
    rootGap: "gap-3",
    icon: "size-11",
    stackGap: "gap-1",
    title: "text-[24px]",
    taglineGap: "gap-2",
    goldBar: "h-[2px] w-4",
    tagline: "text-[10.5px] tracking-[0.16em]",
  },
} as const;

export function BrandLogo({
  className,
  markVariant = "badge",
  showTagline = true,
  iconOnly = false,
  size = "md",
}: BrandLogoProps) {
  const s = BRAND_LOGO_SIZES[size];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center select-none",
        s.rootGap,
        className,
      )}
    >
      <BrandMark variant={markVariant} className={s.icon} />
      {!iconOnly && (
        <span
          className={cn(
            "flex flex-col justify-center leading-none group-data-[collapsible=icon]:hidden",
            s.stackGap,
          )}
        >
          <span
            className={cn(
              "inline-flex items-baseline gap-[0.18em] leading-[0.95] whitespace-nowrap",
              s.title,
            )}
          >
            <span className="font-[750] tracking-[-0.03em] text-foreground">
              Falah
            </span>
            <span className="font-[320] tracking-[0.04em] text-primary">
              ASN
            </span>
          </span>
          {showTagline && (
            <span
              className={cn(
                "inline-flex items-center whitespace-nowrap",
                s.taglineGap,
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-block shrink-0 rounded-full bg-[#DFAA44] dark:bg-[#E7BA5E]",
                  s.goldBar,
                )}
              />
              <span
                className={cn(
                  "font-medium leading-none text-muted-foreground uppercase",
                  s.tagline,
                )}
              >
                Simulasi CAT CPNS
              </span>
            </span>
          )}
        </span>
      )}
    </span>
  );
}
