import { CmaStudioClient } from "@/components/agent/CmaStudioClient";

export const metadata = { title: "CMA Studio" };

export default function CmaStudioPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-ink">CMA Studio</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink/60">
          Prepare a workspace CMA from an MLS record, a previous listing, or a
          property that has never been listed. Manual properties stay on this
          report.
        </p>
      </div>
      <CmaStudioClient />
    </div>
  );
}
