import { HOUZZATPRO_PLATFORM_URL } from "@/lib/tenancy/platform-footer";
import styles from "./royal-collection.module.css";

/** Discreet platform credit for every Royal Collection tenant footer. */
export function RoyalCollectionPlatformAttribution() {
  return (
    <p className={styles.platformAttribution}>
      <span className={styles.platformAttributionMuted}>Powered by </span>
      <a
        className={styles.platformAttributionLink}
        href={HOUZZATPRO_PLATFORM_URL}
        target="_blank"
        rel="noreferrer"
      >
        HouzzatPRO.com
      </a>
    </p>
  );
}
