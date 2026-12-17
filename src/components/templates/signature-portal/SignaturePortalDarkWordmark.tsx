import { SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC } from "@/lib/tenancy/templates/signature-portal-logo";

/**
 * Original light wordmark is 1024×436. The painted mark sits inside
 * transparent padding, so the frame shows that ink without resampling the file.
 */
const CANVAS = { width: 1024, height: 436 };
const INK = { left: 78, top: 146, width: 870, height: 153 };
/** Left edge of the B in BRUCE, measured on the original file, as a share of the painted ink. */
export const SIGNATURE_PORTAL_DARK_WORDMARK_TEXT_ORIGIN = "27.93%";

const FRAME = {
  footer: "relative inline-block h-7 w-[159px] shrink-0 overflow-hidden sm:h-[42px] sm:w-[239px]",
  sheet: "relative inline-block h-[22px] w-[125px] shrink-0 overflow-hidden sm:h-[30px] sm:w-[170px]",
} as const;

export function SignaturePortalDarkWordmark({
  alt,
  size,
}: {
  alt: string;
  size: "footer" | "sheet";
}) {
  return (
    <span className={FRAME[size]}>
      {/* eslint-disable-next-line @next/next/no-img-element -- theme wordmark, not the business logo */}
      <img
        src={SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC}
        alt={alt}
        width={CANVAS.width}
        height={CANVAS.height}
        className="absolute max-w-none"
        style={{
          width: `${(CANVAS.width / INK.width) * 100}%`,
          height: `${(CANVAS.height / INK.height) * 100}%`,
          left: `${(-INK.left / INK.width) * 100}%`,
          top: `${(-INK.top / INK.height) * 100}%`,
        }}
      />
    </span>
  );
}
