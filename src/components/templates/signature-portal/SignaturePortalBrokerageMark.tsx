import { cn } from "@/lib/utils";

export type SignaturePortalBrokerageSurface =
  | "header"
  | "footer"
  | "auth"
  | "about"
  | "agent";

/**
 * Registered brokerage mark for Signature Portal — Semi-Branded.
 * The image keeps its uploaded aspect ratio and alpha. A plate is only a
 * contrast surface on dark chrome; it does not flatten the file.
 */
export function SignaturePortalBrokerageMark({
  logoUrl,
  name,
  surface,
}: {
  logoUrl: string | null;
  name: string | null;
  surface: SignaturePortalBrokerageSurface;
}) {
  const logo = logoUrl?.trim() || null;
  const label = name?.trim() || null;
  if (!logo && !label) return null;

  return (
    <span
      className={cn(
        "flex",
        surface === "header" ? "shrink-0" : "min-w-0",
        layoutClass(surface),
      )}
      data-signature-portal-brokerage={surface}
    >
      {logo ? (
        <span className={plateClass(surface)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- workspace branding URL */}
          <img
            src={logo}
            alt={label ? "" : "Brokerage logo"}
            decoding="async"
            className={cn("block h-auto w-auto object-contain", logoClass(surface))}
          />
        </span>
      ) : null}
      {label ? (
        <span className={cn("min-w-0", nameClass(surface))}>{label}</span>
      ) : null}
    </span>
  );
}

function layoutClass(surface: SignaturePortalBrokerageSurface): string {
  switch (surface) {
    case "header":
      return "items-center gap-2";
    case "footer":
      return "items-center gap-2.5";
    case "auth":
      return "items-center gap-2";
    case "about":
      return "flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3";
    case "agent":
      return "items-center gap-2.5";
    default: {
      const unreachable: never = surface;
      return unreachable;
    }
  }
}

function plateClass(surface: SignaturePortalBrokerageSurface): string | undefined {
  switch (surface) {
    case "header":
    case "auth":
    case "about":
      return "inline-flex shrink-0";
    case "footer":
    case "agent":
      return "inline-flex shrink-0 rounded-md border border-white/40 bg-transparent p-1";
    default: {
      const unreachable: never = surface;
      return unreachable;
    }
  }
}

function logoClass(surface: SignaturePortalBrokerageSurface): string {
  switch (surface) {
    case "header":
      return "max-h-7 max-w-[4.75rem] sm:max-h-8 sm:max-w-[7rem]";
    case "footer":
      return "max-h-10 max-w-[8rem] sm:max-h-12 sm:max-w-[10rem]";
    case "auth":
      return "max-h-8 max-w-[7.5rem]";
    case "about":
      return "max-h-12 max-w-[10rem] sm:max-h-14 sm:max-w-[12rem]";
    case "agent":
      return "max-h-10 max-w-[8.5rem]";
    default: {
      const unreachable: never = surface;
      return unreachable;
    }
  }
}

function nameClass(surface: SignaturePortalBrokerageSurface): string {
  switch (surface) {
    case "header":
      return "text-[11px] font-medium leading-tight text-[#5D6873] sm:text-xs";
    case "footer":
      return "text-sm leading-snug text-white/80";
    case "auth":
      return "truncate text-xs font-medium leading-tight text-[#5D6873]";
    case "about":
      return "text-sm font-medium text-[#142B42]";
    case "agent":
      return "text-[13px] font-light leading-snug text-white/92";
    default: {
      const unreachable: never = surface;
      return unreachable;
    }
  }
}
