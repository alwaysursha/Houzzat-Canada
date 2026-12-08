import { AccountDashboardHeader } from "@/components/account/AccountDashboardHeader";
import { TenantBrandProvider } from "@/components/tenancy/TenantBrandProvider";
import { TenantThemeStyle } from "@/components/tenancy/TenantThemeStyle";
import { prestigeCollectionFonts } from "@/components/templates/prestige-collection/prestige-collection-fonts";
import prestigeCollectionStyles from "@/components/templates/prestige-collection/prestige-collection.module.css";
import { isPrestigeCollectionOneTemplateId } from "@/lib/tenancy/templates";
import { resolveMarketingPresentationBrand } from "@/lib/tenancy/resolve-marketing-tenancy";

export default async function PreferencesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brand = await resolveMarketingPresentationBrand();
  if (!brand) return children;

  const prestige = isPrestigeCollectionOneTemplateId(brand.templateId);

  return (
    <TenantBrandProvider brand={brand}>
      <TenantThemeStyle
        colors={brand.colors}
        isHouzzatWorkspace={brand.isHouzzatWorkspace}
        templateId={brand.templateId}
      />
      {prestige ? (
        <div className={`${prestigeCollectionFonts} ${prestigeCollectionStyles.shell}`}>
          <AccountDashboardHeader brand={brand} />
          {children}
        </div>
      ) : (
        children
      )}
    </TenantBrandProvider>
  );
}
