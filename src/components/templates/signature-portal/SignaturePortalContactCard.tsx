import { Phone } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Signature Portal listing contact card.
 * The circular photo is the centre of the confirmed 4:5 portrait.
 * Workspace records supply every name, title, phone, and logo.
 */
export function SignaturePortalContactCard({
  photoUrl,
  name,
  title,
  phoneLabel,
  phoneHref,
  brokerageLogoUrl,
  brokerageName,
  className,
}: {
  photoUrl: string | null;
  name: string | null;
  title: string | null;
  phoneLabel: string | null;
  phoneHref: string | null;
  brokerageLogoUrl: string | null;
  brokerageName: string | null;
  className?: string;
}) {
  const phone = phoneLabel ? (
    phoneHref ? (
      <a
        href={phoneHref}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#F7F5F2] px-4 py-2.5 text-[15px] font-semibold text-[#142B42] transition hover:bg-white"
      >
        <Phone className="size-4 shrink-0" strokeWidth={2} aria-hidden />
        <span className="min-w-0 truncate">{phoneLabel}</span>
      </a>
    ) : (
      <p className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#F7F5F2] px-4 py-2.5 text-[15px] font-semibold text-[#142B42]">
        <Phone className="size-4 shrink-0" strokeWidth={2} aria-hidden />
        <span className="min-w-0 truncate">{phoneLabel}</span>
      </p>
    )
  ) : null;

  return (
    <section
      aria-labelledby="listing-assigned-agent-heading"
      data-signature-portal-contact-card=""
      className={cn(
        "@container rounded-[22px] bg-[#142B42] px-4 py-4 text-[#F7F5F2]",
        className,
      )}
    >
      <h2 id="listing-assigned-agent-heading" className="sr-only">
        Your assigned Agent
      </h2>
      <div className="flex flex-col items-center text-center">
        {photoUrl ? (
          <div className="size-24 shrink-0 overflow-hidden rounded-full border border-[#B7790C] @[17rem]:size-[6.75rem]">
            {/* eslint-disable-next-line @next/next/no-img-element -- tenant-hosted portrait URL */}
            <img
              src={photoUrl}
              alt=""
              className="h-full w-full object-cover object-center"
              decoding="async"
            />
          </div>
        ) : null}
        {name ? (
          <p className="mt-3 font-[family-name:var(--sp-font-head)] text-xl font-semibold leading-tight tracking-tight">
            {name}
          </p>
        ) : null}
        {title ? (
          <p className="mt-1 text-sm leading-snug text-[#F7F5F2]/78">{title}</p>
        ) : null}
        {phone}
        {brokerageLogoUrl || brokerageName ? (
          <>
            <div aria-hidden className="my-4 h-px w-full bg-[#B7790C]" />
            <div className="flex w-full min-w-0 items-center justify-center gap-2.5">
              {brokerageLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- tenant-hosted brokerage logo
                <img
                  src={brokerageLogoUrl}
                  alt=""
                  className="h-10 w-auto max-w-[6.75rem] shrink-0 object-contain"
                  decoding="async"
                />
              ) : null}
              {brokerageName ? (
                <p className="min-w-0 text-left text-[13px] font-light leading-snug text-[#F7F5F2]/92">
                  {brokerageName}
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
