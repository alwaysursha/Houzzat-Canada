import Link from "next/link";
import { CmaStudioClient } from "@/components/agent/CmaStudioClient";

export const metadata = { title: "CMA Studio" };

export default async function CmaStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; address?: string }>;
}) {
  const params = await searchParams;
  const initialMode =
    params.mode === "manual" || params.mode === "auto" ? params.mode : null;
  const initialAddress = params.address?.trim() || null;
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">CMA Studio</h1>
        <Link href="/agent/cma" className="shrink-0 text-sm text-canopy">
          Saved reports
        </Link>
      </div>
      <CmaStudioClient initialMode={initialMode} initialAddress={initialAddress} />
    </div>
  );
}
