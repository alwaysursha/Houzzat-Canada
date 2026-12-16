import { CmaLibrary } from "@/components/agent/CmaLibrary";

export const metadata = { title: "CMA Studio" };

export default function AgentCmaPage() {
  return (
    <div className="min-w-0 space-y-4">
      <h1 className="font-display text-3xl text-ink sm:text-4xl">CMA Studio</h1>
      <CmaLibrary />
    </div>
  );
}
