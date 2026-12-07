import Link from "next/link";
import type { PrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import styles from "./prestige-collection.module.css";

const DISCOVER = [
  { href: "/search?transactionType=SALE", label: "Homes for sale" },
  { href: "/search?transactionType=LEASE", label: "Homes for lease" },
  { href: "/search?status=SOLD&transactionType=SALE", label: "Sold properties" },
  { href: "/open-houses", label: "Open houses" },
  { href: "/pre-construction", label: "Preconstruction" },
  { href: "/communities", label: "Communities" },
] as const;

const TOOLS = [
  { href: "/home-valuation", label: "Estimated property value" },
  { href: "/tools/affordability", label: "Affordability" },
  { href: "/tools/seller-readiness", label: "Seller readiness" },
  { href: "/route-planner", label: "Route planner" },
  { href: "/blog", label: "Journal" },
  { href: "/about", label: "About" },
] as const;

export function PrestigeCollectionFooter({ view }: { view: PrestigeCollectionView }) {
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.footerGrid}`}>
        <div>
          <p className={styles.script}>{view.brandName}</p>
          {view.brokerageName ? <p className={styles.muted}>{view.brokerageName}</p> : null}
          {view.brokeragePhone ? <p className={styles.muted}>{view.brokeragePhone}</p> : null}
          {view.agentPhone ? <p className={styles.muted}>{view.agentPhone}</p> : null}
          {view.email ? <p className={styles.muted}>{view.email}</p> : null}
        </div>
        <div>
          <p className={styles.kicker}>Discover</p>
          {DISCOVER.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </div>
        <div>
          <p className={styles.kicker}>Tools</p>
          {TOOLS.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </div>
        <div>
          <p className={styles.kicker}>Account</p>
          <Link href="/account">Saved homes and searches</Link>
          <Link href="/account/searches">Property alerts</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
      </div>
      <p className={`${styles.wrap} ${styles.legal}`}>
        Listing information appears only when this workspace has an authorized feed.
        Powered by HouzzatPRO.
      </p>
    </footer>
  );
}
