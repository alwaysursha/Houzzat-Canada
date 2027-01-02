import { PlatformAiSalesAssistantAdmin } from "@/components/platform/PlatformAiSalesAssistantAdmin";
import { PlatformMarketingAdmin } from "@/components/platform/PlatformMarketingAdmin";

export default function PlatformMarketingPage() {
  return (
    <>
      <PlatformMarketingAdmin />
      <PlatformAiSalesAssistantAdmin />
    </>
  );
}
