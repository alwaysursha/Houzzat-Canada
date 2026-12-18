import { PlatformPageHeader } from "@/components/platform/PlatformUi";
import { MortgageFallbackForm } from "@/components/platform/MortgageFallbackForm";
import { readMortgageFallbackRate } from "@/lib/mortgage/rate-service";

export default async function PlatformMortgageFallbackPage() {
  const current = await readMortgageFallbackRate();
  return (
    <>
      <PlatformPageHeader
        title="Mortgage reference"
        description="Platform fallback used when the Bank of Canada posted-rate feed has no verified observation. Workspaces do not set this rate."
      />
      <MortgageFallbackForm initialRate={current.rate} updatedAt={current.updatedAt} />
    </>
  );
}
