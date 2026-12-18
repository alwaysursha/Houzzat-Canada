import type { Metadata } from "next";
import { MortgageCentre } from "@/components/mortgage/MortgageCentre";
import { buildMarketingPageMetadata } from "@/lib/tenancy/marketing-page-metadata";
import { readMortgageQuery } from "@/lib/mortgage/mortgage-query";

const PAGE_TITLE = "Mortgage Centre";
const PAGE_DESCRIPTION =
  "Estimate a Canadian fixed-rate mortgage payment, ownership costs, affordability, and Ontario closing costs. Posted rate references come from the Bank of Canada.";

export async function generateMetadata(): Promise<Metadata> {
  return buildMarketingPageMetadata({
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    path: "/mortgage-calculator",
  });
}

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MortgageCalculatorPage({ searchParams }: PageProps) {
  const initialQuery = readMortgageQuery(await searchParams);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <MortgageCentre initialQuery={initialQuery} />
    </div>
  );
}
