import { Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./SignaturePortalContactCard.module.css";

/** Signature Portal only. All identity and assets come from the existing resolver. */
export function SignaturePortalContactCard({
  photoUrl, name, title, phoneLabel, phoneHref,
  brokerageLogoUrl, brokerageName, className,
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
  const phoneContent = phoneLabel ? (
    <>
      <Phone className={styles.phoneIcon} strokeWidth={1.85} aria-hidden />
      <span className={styles.phoneLabel}>{phoneLabel}</span>
    </>
  ) : null;

  const hasDetails = Boolean(name || title || phoneLabel);

  return (
    <section
      aria-labelledby="listing-assigned-agent-heading"
      data-signature-portal-contact-card=""
      className={cn(styles.card, className)}
    >
      <div className={styles.inner}>
        <h2 id="listing-assigned-agent-heading" className={styles.heading}>
          Your assigned agent
        </h2>

        {(photoUrl || hasDetails) && (
          <div className={cn(styles.profile, (!photoUrl || !hasDetails) && styles.single)}>
            {photoUrl && (
              <div className={styles.portrait}>
                {/* eslint-disable-next-line @next/next/no-img-element -- tenant-hosted portrait URL */}
                <img src={photoUrl} alt="" decoding="async" />
              </div>
            )}
            {hasDetails && (
              <div className={styles.details}>
                {name && <p className={styles.name}>{name}</p>}
                {title && <p className={styles.designation}>{title}</p>}
                {phoneContent && (
                  phoneHref ? (
                    <a className={styles.phone} href={phoneHref}>{phoneContent}</a>
                  ) : (
                    <p className={styles.phone}>{phoneContent}</p>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {(brokerageLogoUrl || brokerageName) && (
          <div className={styles.brokerage}>
            {brokerageLogoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- tenant-hosted brokerage logo
              <img className={styles.brokerageLogo} src={brokerageLogoUrl} alt="" decoding="async" />
            )}
            {brokerageName && <p className={styles.brokerageName}>{brokerageName}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
