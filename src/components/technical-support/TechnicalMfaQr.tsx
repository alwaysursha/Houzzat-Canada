"use client";

import { technicalMfaQrSvg } from "@/lib/technical-support/qr-svg";

export function TechnicalMfaQr({ value }: { value: string }) {
  const svg = technicalMfaQrSvg(value);
  return (
    <div
      className="inline-block rounded-lg bg-white p-2"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
