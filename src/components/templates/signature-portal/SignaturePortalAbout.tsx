import { SignaturePortalBrokerageMark } from "@/components/templates/signature-portal/SignaturePortalBrokerageMark";
import { formatPhoneDisplay } from "@/lib/phone/format";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";

function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

export function SignaturePortalAbout({ view }: { view: SignaturePortalView }) {
  const name = view.name.trim();
  const phone = view.phone?.trim() || null;
  const phoneLabel = phone ? formatPhoneDisplay(phone) || phone : null;
  const phoneHref = phone ? telHref(phone) : null;
  const email = view.email?.trim() || null;

  return (
    <article className="bg-[#F7F5F2] text-[#101B2D]">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:flex-row lg:items-center lg:px-8">
        {view.photoUrl ? (
          <div className="size-36 shrink-0 overflow-hidden rounded-full ring-2 ring-white sm:size-44">
            {/* eslint-disable-next-line @next/next/no-img-element -- workspace portrait URL */}
            <img
              src={view.photoUrl}
              alt=""
              className="h-full w-full object-cover object-top"
              decoding="async"
            />
          </div>
        ) : null}
        <div className="min-w-0 max-w-xl">
          {name ? (
            <h1 className="font-[family-name:var(--sp-font-head)] text-3xl font-semibold tracking-tight sm:text-4xl">
              {name}
            </h1>
          ) : null}
          {view.title ? (
            <p className="mt-2 text-sm text-[#5D6873]">{view.title}</p>
          ) : null}
          {view.bio ? (
            <p className="mt-4 text-sm leading-relaxed text-[#101B2D]">{view.bio}</p>
          ) : null}
          <div className="mt-5">
            <SignaturePortalBrokerageMark
              logoUrl={view.brokerage.logoUrl}
              name={view.brokerageName}
              surface="about"
            />
          </div>
          {phoneLabel || email ? (
            <div className="mt-4 flex flex-col items-start gap-1 text-sm">
              {phoneLabel ? (
                phoneHref ? (
                  <a href={phoneHref} className="text-[#142B42] underline-offset-2 hover:underline">
                    {phoneLabel}
                  </a>
                ) : (
                  <p>{phoneLabel}</p>
                )
              ) : null}
              {email ? (
                <a href={`mailto:${email}`} className="text-[#142B42] underline-offset-2 hover:underline">
                  {email}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
