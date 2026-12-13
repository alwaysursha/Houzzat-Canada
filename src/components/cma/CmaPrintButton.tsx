"use client";

export function CmaPrintButton() {
  return (
    <button
      type="button"
      className="rounded-lg border border-[#1c1917]/15 px-4 py-2 text-sm"
      onClick={() => window.print()}
    >
      Print
    </button>
  );
}
