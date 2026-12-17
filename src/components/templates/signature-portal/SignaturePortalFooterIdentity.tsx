import { SignaturePortalDarkWordmark } from "@/components/templates/signature-portal/SignaturePortalDarkWordmark";

/**
 * Gold already painted in the light wordmark underline.
 * Measured from the opaque pixels of that file.
 */
const WORDMARK_GOLD = "#B7790C";

/**
 * Approved dark-surface footer identity.
 * Rendered only for the workspace that owns the light wordmark.
 * Agent name, designation, phone, and brokerage come from the workspace.
 * Membership marks stay off until an authoritative membership record
 * and an official dark-background asset both exist.
 */
export function SignaturePortalFooterIdentity({
  name,
  title,
  phoneLabel,
  phoneHref,
  brokerageName,
  brokerageLogoUrl,
}: {
  name: string;
  title: string | null;
  phoneLabel: string | null;
  phoneHref: string | null;
  brokerageName: string | null;
  brokerageLogoUrl: string | null;
}) {
  const agentName = name.trim();
  const designation = title?.trim() || null;
  const brokerage = brokerageName?.trim() || null;
  const logo = brokerageLogoUrl?.trim() || null;
  const showAgent = Boolean(agentName || designation);
  const showBrokerage = Boolean(logo || brokerage);
  const phone = phoneLabel?.trim() || null;

  return (
    <div
      className="inline-flex w-fit max-w-full flex-col items-stretch gap-3.5"
      data-signature-portal-footer-identity=""
    >
      <SignaturePortalDarkWordmark alt={agentName || "Business logo"} size="footer" />
      <span className="h-px" style={{ backgroundColor: WORDMARK_GOLD }} aria-hidden="true" />
      {showAgent || showBrokerage ? (
        <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-stretch sm:gap-5">
          {showAgent ? (
            <div className="flex min-w-0 flex-col justify-center">
              {agentName ? (
                <p className="font-[family-name:var(--sp-font-head)] text-xl font-semibold leading-tight text-[#F7F5F2]">
                  {agentName}
                </p>
              ) : null}
              {designation ? (
                <p className="mt-0.5 text-[15px] leading-snug text-[#F7F5F2]">{designation}</p>
              ) : null}
            </div>
          ) : null}
          {showAgent && showBrokerage ? (
            <span
              className="hidden w-px shrink-0 sm:block"
              style={{ backgroundColor: WORDMARK_GOLD }}
              aria-hidden="true"
            />
          ) : null}
          {showBrokerage ? (
            <div className="flex min-w-0 items-center gap-2.5">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- workspace branding URL
                <img
                  src={logo}
                  alt=""
                  decoding="async"
                  className="block h-auto w-auto max-h-12 max-w-[3.25rem] shrink-0 bg-transparent object-contain"
                />
              ) : null}
              {brokerage ? (
                <p className="max-w-[7.25rem] text-[15px] leading-snug text-[#F7F5F2]">{brokerage}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {phone ? (
        <div className="flex min-w-0 items-center">
          {phoneHref ? (
            <a
              href={phoneHref}
              className="inline-flex min-w-0 items-center gap-2 text-base text-[#F7F5F2] hover:text-white"
            >
              <PhoneIcon />
              <span>{phone}</span>
            </a>
          ) : (
            <p className="inline-flex min-w-0 items-center gap-2 text-base text-[#F7F5F2]">
              <PhoneIcon />
              <span>{phone}</span>
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function PhoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-[1.15em] w-[1.15em] shrink-0"
      fill="none"
      stroke={WORDMARK_GOLD}
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 3.75h2.05c.38 0 .71.26.8.63l.72 2.7a.85.85 0 0 1-.42.93l-1.45.84a11.6 11.6 0 0 0 5.45 5.45l.84-1.45a.85.85 0 0 1 .93-.42l2.7.72c.37.09.63.42.63.8V16.2A1.8 1.8 0 0 1 18.5 18 15.2 15.2 0 0 1 6 5.5a1.8 1.8 0 0 1 2-1.75Z" />
    </svg>
  );
}
