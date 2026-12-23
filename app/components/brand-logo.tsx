import { useId } from "react";
import { cn } from "cn";

const SHIELD_LEFT_PATH =
  "M 14.5 10 L 38.6 10 L 35.9 16.2 L 15.2 16.2 C 14.6 16.2 14.2 16.6 14.2 17.2 L 14.2 33.4 C 14.2 41.3 19.6 47.0 27.8 51.0 L 27.8 57.6 C 16.4 52.4 8 44.6 8 33.8 L 8 16.5 C 8 12.9 10.9 10 14.5 10 Z";

const SHIELD_RIGHT_PATH =
  "M 43.8 26.8 L 50 23.8 L 50 33.8 C 50 44.6 41.6 52.4 30.2 57.6 L 30.2 51.0 C 38.4 47.0 43.8 41.3 43.8 33.4 Z";

const LETTER_F_PATH =
  "M 20.5 21.8 L 39.2 21.8 L 37.2 27.6 L 26.5 27.6 L 26.5 32.8 L 36.2 32.8 L 34.4 38.4 L 26.5 38.4 L 26.5 46.8 C 24.0 45.2 22.0 43.4 20.5 41.3 Z";

const STAR_PATH =
  "M 47.5 3.5 Q 48.6 12.4 57.5 13.5 Q 48.6 14.6 47.5 23.5 Q 46.4 14.6 37.5 13.5 Q 46.4 12.4 47.5 3.5 Z";

export interface BrandMarkProps {
  /** "badge" renders the white+gold Perisai Amanah inside a rounded Civic Teal app icon; "mark" renders the freestanding color mark. */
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
            id={`${uid}-l`}
            x1="8"
            y1="10"
            x2="28"
            y2="57.6"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" className="[stop-color:#0E786E] dark:[stop-color:#2BB8A6]" />
            <stop offset="100%" className="[stop-color:#095C54] dark:[stop-color:#178F82]" />
          </linearGradient>
          <linearGradient
            id={`${uid}-r`}
            x1="50"
            y1="23.8"
            x2="30"
            y2="57.6"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" className="[stop-color:#2BB8A6] dark:[stop-color:#48D6C3]" />
            <stop offset="100%" className="[stop-color:#0E786E] dark:[stop-color:#21A393]" />
          </linearGradient>
        </defs>
        <path d={SHIELD_LEFT_PATH} fill={`url(#${uid}-l)`} />
        <path d={SHIELD_RIGHT_PATH} fill={`url(#${uid}-r)`} />
        <path
          d={LETTER_F_PATH}
          className="fill-[#138479] dark:fill-[#35C4B2]"
        />
        <path
          d={STAR_PATH}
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
      <g transform="translate(15.5, 16.5)">
        <path d={SHIELD_LEFT_PATH} fill="#FFFFFF" />
        <path d={SHIELD_RIGHT_PATH} fill="#FFFFFF" fillOpacity="0.93" />
        <path d={LETTER_F_PATH} fill="#FFFFFF" />
        <path d={STAR_PATH} fill="#E7BA5E" />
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
