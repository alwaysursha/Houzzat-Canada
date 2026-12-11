import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import type { VerificationIndicator } from "@/lib/crm/contact-verification";
import { cn } from "@/lib/utils";

/** Shared Leads desk contact indicator. Profile tags do not also show this icon. */
export function ContactValidityIcon({
  verified,
  indicator,
  className,
}: {
  verified?: boolean;
  indicator?: VerificationIndicator;
  className?: string;
}) {
  const kind = indicator ?? (verified ? "check" : "warn");
  if (kind === "check") {
    return (
      <CircleCheck
        className={cn("size-3.5 text-[#28754D]", className)}
        strokeWidth={2}
      />
    );
  }
  if (kind === "cross") {
    return (
      <CircleX
        className={cn("size-3.5 text-[#BC3541]", className)}
        strokeWidth={2}
      />
    );
  }
  return (
    <TriangleAlert
      className={cn("size-3.5 text-[#d4a574]", className)}
      strokeWidth={2}
    />
  );
}
