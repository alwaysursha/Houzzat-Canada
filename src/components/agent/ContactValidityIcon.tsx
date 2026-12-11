import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import type { VerificationIndicator } from "@/lib/crm/contact-verification";
import { cn } from "@/lib/utils";

/** Shared Leads desk contact indicator. Profile tags do not also show this icon. */
export function ContactValidityIcon({
  verified,
  indicator,
  className,
  color,
}: {
  verified?: boolean;
  indicator?: VerificationIndicator;
  className?: string;
  color?: string;
}) {
  const kind = indicator ?? (verified ? "check" : "warn");
  const tone =
    color ??
    (kind === "check" ? "#28754D" : kind === "cross" ? "#BC3541" : "#d4a574");
  if (kind === "check") {
    return (
      <CircleCheck
        className={cn("size-3.5", className)}
        style={{ color: tone }}
        strokeWidth={2}
      />
    );
  }
  if (kind === "cross") {
    return (
      <CircleX
        className={cn("size-3.5", className)}
        style={{ color: tone }}
        strokeWidth={2}
      />
    );
  }
  return (
    <TriangleAlert
      className={cn("size-3.5", className)}
      style={{ color: tone }}
      strokeWidth={2}
    />
  );
}
