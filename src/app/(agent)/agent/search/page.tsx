import { MlsDisclaimer } from "@/components/compliance/MlsDisclaimer";
import { AgentPropertiesExperience } from "@/components/agent/properties/AgentPropertiesExperience";

export const metadata = { title: "Properties · CRM" };

/**
 * Staff MLS properties inside the CRM shell.
 */
export default function AgentSearchPage() {
  return (
    <div className="flex h-[calc(100dvh-8.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full min-w-0 flex-col bg-mist lg:h-[calc(100dvh-7rem)]">
      <AgentPropertiesExperience />
      <div className="shrink-0 border-t border-line/80 bg-surface px-4 py-1.5">
        <MlsDisclaimer className="text-[10px] leading-snug text-ink/40" />
      </div>
    </div>
  );
}
